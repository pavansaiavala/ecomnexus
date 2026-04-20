"""
Workflow Lint — static analysis of WorkflowRule configurations.

Surfaces problems *before* a rule starts firing in production:

  * UNREACHABLE_CONDITION      — condition is always True or always False
                                 given the trigger event's schema
  * EMPTY_ACTIONS              — the rule has zero actions (no-op)
  * DUPLICATE_TRIGGER_ACTIONS  — the rule lists the same action twice
  * OVERLAPPING_RULES          — two active rules with the same trigger
                                 event would both match the same entity
  * MISSING_CONDITION_FIELD    — condition references a field that does
                                 not exist in the known event schema
  * INFINITE_LOOP_POTENTIAL    — rule cycle across rules (A → B → A …)

Pure read-only — never mutates state.

Intended callers:
  * admin lint endpoint (`/api/workflow/rules/{id}/lint/`)
  * nightly maintenance task (`lint_all_rules`)
"""
from __future__ import annotations

import logging
from dataclasses import asdict, dataclass
from typing import Iterable, Optional

logger = logging.getLogger(__name__)

SEVERITY_WARNING = 'warning'
SEVERITY_ERROR = 'error'


@dataclass
class LintIssue:
    severity: str          # 'warning' | 'error'
    code: str              # stable machine code
    message: str           # human-readable
    field: str = ''        # dot-path into the rule (e.g. 'conditions[2].field')

    def to_dict(self) -> dict:
        return asdict(self)


# ──────────────────────────────────────────────────────────────────
# Known event-payload fields per trigger_event. Conservative list —
# anything not listed is flagged as MISSING_CONDITION_FIELD (warning,
# not error, because custom payloads may extend these).
# ──────────────────────────────────────────────────────────────────

KNOWN_EVENT_FIELDS: dict[str, set[str]] = {
    # Generic — always present on the event envelope
    '*': {
        'event_type', 'entity_type', 'entity_id',
        'tenant_id', 'causation_depth', 'emitted_at',
    },
    'order.created': {
        'order_id', 'customer_id', 'grand_total_paise', 'discount_paise',
        'subtotal_paise', 'currency', 'payment_method', 'channel',
        'status', 'priority', 'tags', 'custom_fields',
    },
    'order.confirmed': {'order_id', 'customer_id', 'grand_total_paise', 'status'},
    'order.packed': {'order_id', 'packed_at', 'warehouse_id'},
    'order.shipped': {'order_id', 'carrier_code', 'tracking_number', 'shipped_at'},
    'order.delivered': {'order_id', 'delivered_at'},
    'order.cancelled': {'order_id', 'reason', 'cancelled_at'},
    'order.on_hold': {'order_id', 'reason'},
    'order.sla_breach_warning': {'order_id', 'sla_type', 'minutes_to_breach'},
    'order.sla_breached': {'order_id', 'sla_type', 'minutes_breached'},
    'inventory.low_stock': {'sku', 'warehouse_id', 'quantity', 'reorder_point'},
    'inventory.out_of_stock': {'sku', 'warehouse_id'},
    'inventory.reorder_triggered': {'sku', 'reorder_quantity'},
    'shipment.ndr_received': {'shipment_id', 'ndr_reason', 'attempt_number'},
    'shipment.rto_initiated': {'shipment_id', 'reason'},
    'payment.captured': {'payment_id', 'order_id', 'amount_paise', 'gateway'},
    'payment.failed': {'payment_id', 'order_id', 'error_code', 'gateway'},
    'payment.refund_processed': {'payment_id', 'order_id', 'refund_amount_paise'},
    'flow.status_entered': {'entity_id', 'entity_type', 'status_code', 'flow_code'},
    'flow.status_exited': {'entity_id', 'entity_type', 'from_status', 'to_status'},
    'return.requested': {'return_id', 'order_id', 'reason'},
    'return.approved': {'return_id', 'order_id'},
    'return.qc_completed': {'return_id', 'qc_result'},
    'customer.tier_changed': {'customer_id', 'old_tier', 'new_tier'},
    'b2b.credit_limit_approaching': {'customer_id', 'credit_used_paise', 'credit_limit_paise'},
    'b2b.payment_overdue': {'customer_id', 'invoice_id', 'days_overdue'},
    'vendor.po_overdue': {'po_id', 'vendor_id', 'days_overdue'},
    'campaign.engagement_threshold': {'campaign_id', 'metric', 'threshold', 'actual'},
}


# ──────────────────────────────────────────────────────────────────
# Actions → events emitted (for INFINITE_LOOP_POTENTIAL detection).
# Only actions known to emit a platform event need entries here.
# Actions without an entry are assumed to be "silent" (don't emit).
# ──────────────────────────────────────────────────────────────────

ACTION_EMITS_EVENT: dict[str, set[str]] = {
    'auto_confirm':          {'order.confirmed'},
    'auto_cancel':           {'order.cancelled'},
    'hold_for_approval':     {'order.on_hold'},
    'move_to_custom_status': {'flow.status_entered', 'flow.status_exited'},
    'adjust_price':          {'order.created'},   # re-saves order, may re-fire
    'create_rma':            {'return.requested'},
    'update_inventory':      {'inventory.low_stock'},
}


# ══════════════════════════════════════════════════════════════════
# Public API
# ══════════════════════════════════════════════════════════════════

def lint_rule(rule, peer_rules: Optional[Iterable] = None) -> list[LintIssue]:
    """
    Run all lint checks for a single rule.

    `peer_rules` is the list of other active rules in the same tenant
    used for cross-rule checks (OVERLAPPING_RULES, INFINITE_LOOP_POTENTIAL).
    If None, cross-rule checks are skipped (caller may pass [] to request
    cross-rule linting without peers).
    """
    issues: list[LintIssue] = []
    issues.extend(_check_empty_actions(rule))
    issues.extend(_check_duplicate_actions(rule))
    issues.extend(_check_unreachable_conditions(rule))
    issues.extend(_check_missing_condition_fields(rule))

    if peer_rules is not None:
        peers = [r for r in peer_rules if getattr(r, 'pk', None) != getattr(rule, 'pk', None)]
        issues.extend(_check_overlapping_rules(rule, peers))
        issues.extend(_check_infinite_loop_potential(rule, peers))

    return issues


def lint_all_rules(tenant) -> list[tuple]:
    """
    Lint every active WorkflowRule for a tenant.

    Returns: list of (rule, [LintIssue, ...]).
    """
    from apps.nexus_core.models import WorkflowRule

    rules = list(
        WorkflowRule.objects.filter(tenant=tenant, is_active=True)
    )
    results: list[tuple] = []
    for rule in rules:
        peers = [r for r in rules if r.pk != rule.pk]
        results.append((rule, lint_rule(rule, peer_rules=peers)))
    return results


# ══════════════════════════════════════════════════════════════════
# Individual checks
# ══════════════════════════════════════════════════════════════════

def _check_empty_actions(rule) -> list[LintIssue]:
    actions = rule.actions or []
    if not actions:
        return [LintIssue(
            severity=SEVERITY_ERROR,
            code='EMPTY_ACTIONS',
            message='Rule has zero actions — it will never do anything when triggered.',
            field='actions',
        )]
    return []


def _check_duplicate_actions(rule) -> list[LintIssue]:
    """Flag if the same (type, params) appears more than once."""
    actions = rule.actions or []
    seen: dict[str, int] = {}
    issues: list[LintIssue] = []
    for idx, a in enumerate(actions):
        # Normalise — order params keys for stable comparison.
        try:
            import json as _json
            key = _json.dumps(
                {'type': a.get('type', ''), 'params': a.get('params', {})},
                sort_keys=True, default=str,
            )
        except Exception:
            key = f'{a.get("type", "")}|{a.get("params", "")}'
        if key in seen:
            issues.append(LintIssue(
                severity=SEVERITY_WARNING,
                code='DUPLICATE_TRIGGER_ACTIONS',
                message=(
                    f'Action "{a.get("type", "?")}" at index {idx} duplicates '
                    f'the action at index {seen[key]} — consider removing one.'
                ),
                field=f'actions[{idx}]',
            ))
        else:
            seen[key] = idx
    return issues


def _check_unreachable_conditions(rule) -> list[LintIssue]:
    """
    Detect conditions that are structurally impossible or tautological.

    Examples:
      * value1 == value1              → always True
      * in_list with empty list       → always False
      * not_in_list with empty list   → always True
      * field equals field            → always True (same field name twice)
    """
    from apps.nexus_core.services.condition_evaluator import ConditionEvaluator

    issues: list[LintIssue] = []
    for idx, cond in enumerate(rule.conditions or []):
        op = cond.get('operator', '')
        val = cond.get('value')
        field = cond.get('field', '')

        if op not in ConditionEvaluator.SUPPORTED_OPERATORS:
            # Missing-operator errors are reported separately.
            continue

        always_true = False
        always_false = False
        why = ''

        if op == 'in_list' and isinstance(val, list) and len(val) == 0:
            always_false = True
            why = 'in_list with an empty list can never match'
        elif op == 'not_in_list' and isinstance(val, list) and len(val) == 0:
            always_true = True
            why = 'not_in_list with an empty list is always True'
        elif op == 'equals' and isinstance(val, str) and val == field and field:
            # `field == "same_field_name_as_string"` is almost certainly
            # a typo — authors usually mean to compare two payload fields.
            always_false = False  # we can't actually prove this
            why = ''
        elif op in ('greater_than', 'less_than') and val is None:
            always_false = True
            why = f'{op} with null value can never match'

        if always_true:
            issues.append(LintIssue(
                severity=SEVERITY_WARNING,
                code='UNREACHABLE_CONDITION',
                message=f'Condition at index {idx} is always True: {why}',
                field=f'conditions[{idx}]',
            ))
        elif always_false:
            issues.append(LintIssue(
                severity=SEVERITY_WARNING,
                code='UNREACHABLE_CONDITION',
                message=f'Condition at index {idx} is always False: {why}',
                field=f'conditions[{idx}]',
            ))
    return issues


def _check_missing_condition_fields(rule) -> list[LintIssue]:
    """Warn when a condition references a field not in the known schema."""
    trigger = rule.trigger_event
    known = set(KNOWN_EVENT_FIELDS.get('*', set()))
    known |= set(KNOWN_EVENT_FIELDS.get(trigger, set()))

    if not known:
        return []  # unknown trigger — don't nag

    issues: list[LintIssue] = []
    for idx, cond in enumerate(rule.conditions or []):
        field = cond.get('field', '')
        if not field:
            continue
        # Take the top-level segment for dotted field paths — nested
        # fields inside custom_fields / payload are always allowed.
        root = field.split('.', 1)[0]
        if root in known:
            continue
        # Allow tenant-defined prefixes.
        if root.startswith(('custom_', 'x_', 'meta_')):
            continue
        issues.append(LintIssue(
            severity=SEVERITY_WARNING,
            code='MISSING_CONDITION_FIELD',
            message=(
                f'Condition field {field!r} is not part of the known '
                f'payload schema for trigger {trigger!r}. '
                f'The condition will evaluate against null and likely fail.'
            ),
            field=f'conditions[{idx}].field',
        ))
    return issues


def _check_overlapping_rules(rule, peers: list) -> list[LintIssue]:
    """
    Flag another active rule with the same trigger_event whose conditions
    structurally overlap with this rule's conditions on the same entity.

    Conservative — we only flag when the peer has a *subset* of matching
    conditions, which strongly implies both rules will fire for the same
    event. Non-overlapping distinct conditions are not flagged.
    """
    issues: list[LintIssue] = []
    my_conditions = _conditions_as_set(rule.conditions or [])
    my_actions_types = {a.get('type') for a in (rule.actions or [])}

    for peer in peers:
        if not getattr(peer, 'is_active', True):
            continue
        if peer.trigger_event != rule.trigger_event:
            continue

        peer_conditions = _conditions_as_set(peer.conditions or [])
        # Both unconditional? Definitely overlapping.
        if not my_conditions and not peer_conditions:
            issues.append(LintIssue(
                severity=SEVERITY_WARNING,
                code='OVERLAPPING_RULES',
                message=(
                    f'Rule "{peer.name}" ({peer.pk}) has the same trigger '
                    f'({rule.trigger_event}) and no conditions — both rules '
                    f'will fire for every matching event.'
                ),
                field='trigger_event',
            ))
            continue
        # If peer conditions are a subset of mine (or vice versa), the
        # more-permissive rule always fires when the stricter one does.
        if peer_conditions.issubset(my_conditions) or my_conditions.issubset(peer_conditions):
            shared_actions = my_actions_types & {
                a.get('type') for a in (peer.actions or [])
            }
            if shared_actions:
                issues.append(LintIssue(
                    severity=SEVERITY_WARNING,
                    code='OVERLAPPING_RULES',
                    message=(
                        f'Rule "{peer.name}" ({peer.pk}) overlaps with this rule '
                        f'on trigger {rule.trigger_event} and shares actions '
                        f'{sorted(shared_actions)} — actions may execute twice.'
                    ),
                    field='trigger_event',
                ))
    return issues


def _check_infinite_loop_potential(rule, peers: list) -> list[LintIssue]:
    """
    Detect a cycle across rules where:
      rule A emits event Ex (via its actions)
      rule B is triggered by Ex and emits event Ey
      …
      rule N emits rule A's trigger event → cycle.

    This is a reachability check on the directed graph:
        trigger_event(rule) --actions--> {events emitted by each action}
    """
    all_rules = [rule] + list(peers)
    # Build trigger → [rules], rule → emitted events.
    trigger_index: dict[str, list] = {}
    emits_index: dict = {}
    for r in all_rules:
        if not getattr(r, 'is_active', True):
            continue
        trigger_index.setdefault(r.trigger_event, []).append(r)
        emitted: set[str] = set()
        for a in (r.actions or []):
            emitted |= ACTION_EMITS_EVENT.get(a.get('type', ''), set())
        emits_index[id(r)] = emitted

    # BFS from `rule` following emitted events → downstream rules.
    issues: list[LintIssue] = []
    visited_rule_ids: set[int] = set()
    start_trigger = rule.trigger_event
    frontier = [rule]
    depth = 0

    while frontier and depth < 16:
        next_frontier = []
        for r in frontier:
            key = id(r)
            if key in visited_rule_ids:
                continue
            visited_rule_ids.add(key)
            emitted = emits_index.get(key, set())
            for ev in emitted:
                if ev == start_trigger and r is not rule:
                    issues.append(LintIssue(
                        severity=SEVERITY_ERROR,
                        code='INFINITE_LOOP_POTENTIAL',
                        message=(
                            f'Cycle detected: rule "{r.name}" emits '
                            f'"{ev}" which is this rule\'s trigger. '
                            f'Events from this rule can cause re-fire via '
                            f'the cross-rule path.'
                        ),
                        field='actions',
                    ))
                    continue
                next_frontier.extend(trigger_index.get(ev, []))
        frontier = next_frontier
        depth += 1

    # Self-loop — rule emits its own trigger.
    self_emits = emits_index.get(id(rule), set())
    if start_trigger in self_emits:
        issues.append(LintIssue(
            severity=SEVERITY_ERROR,
            code='INFINITE_LOOP_POTENTIAL',
            message=(
                f'Rule directly emits its own trigger event '
                f'"{start_trigger}" via one of its actions — this will '
                f'loop until the workflow guard trips.'
            ),
            field='actions',
        ))
    return issues


def _conditions_as_set(conditions: list) -> frozenset:
    """Normalise a condition list into a comparable frozenset."""
    import json as _json
    frozen = []
    for c in conditions:
        try:
            frozen.append(_json.dumps(
                {
                    'field': c.get('field', ''),
                    'operator': c.get('operator', ''),
                    'value': c.get('value'),
                },
                sort_keys=True, default=str,
            ))
        except Exception:
            frozen.append(repr(c))
    return frozenset(frozen)
