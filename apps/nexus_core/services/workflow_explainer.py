"""
Workflow Explainer — "Why didn't this rule fire?"

Provides a dry-run trace of a WorkflowRule against an event payload:
  * trigger_event match check
  * per-condition evaluation trace with reasons for failure
  * guard simulation (without mutating counters)
  * final verdict

Pure read-only — never mutates state, never emits events, never touches
cache counters. Safe to call from admin UI, debug tools, and tests.

Usage:
    explanation = WorkflowExplainer.explain(rule, event_payload)
    # {
    #   'trigger_match': True,
    #   'conditions': [
    #     {'condition_json': {...}, 'evaluation_result': False,
    #      'reason_if_false': 'grand_total_paise (4500) is not > 50000'},
    #     ...
    #   ],
    #   'would_execute': False,
    #   'guard_status': {'would_trip': False, 'reason_if_would_trip': ''},
    # }

    # Admin "test flow" endpoint helper
    explanation = WorkflowExplainer.simulate_rule(rule_id, historical_event_payload)
"""
from __future__ import annotations

import logging
from typing import Any

logger = logging.getLogger(__name__)


class WorkflowExplainer:
    """Pure read-only introspection of a WorkflowRule — no side effects."""

    @classmethod
    def explain(cls, rule, event_payload: dict) -> dict:
        """
        Return a dict explaining whether `rule` would fire for `event_payload`.

        Does NOT mutate state and does NOT increment guard counters.
        """
        payload = event_payload or {}

        # 1) Trigger match — does the payload's event_type match the rule?
        event_type = payload.get('event_type') or payload.get('trigger_event') or ''
        trigger_match = (event_type == rule.trigger_event)

        # 2) Per-condition trace
        conditions_trace = cls._trace_conditions(
            conditions=rule.conditions or [],
            condition_logic=getattr(rule, 'condition_logic', 'AND'),
            payload=payload,
        )

        # 3) Overall conditions verdict (same aggregation as ConditionEvaluator)
        condition_logic = getattr(rule, 'condition_logic', 'AND')
        per_condition_bools = [
            (c['evaluation_result'] is True) for c in conditions_trace
        ]
        if not conditions_trace:
            conditions_passed = True  # unconditional rule
        elif condition_logic == 'OR':
            conditions_passed = any(per_condition_bools)
        else:
            conditions_passed = all(per_condition_bools)

        # 4) Guard simulation — READ ONLY, NEVER increments counters
        guard_status = cls._simulate_guard(rule, payload)

        would_execute = bool(
            trigger_match
            and conditions_passed
            and getattr(rule, 'is_active', True)
            and not guard_status['would_trip']
        )

        return {
            'rule_id': str(getattr(rule, 'id', '') or getattr(rule, 'pk', '') or ''),
            'rule_name': getattr(rule, 'name', ''),
            'trigger_match': trigger_match,
            'rule_active': bool(getattr(rule, 'is_active', True)),
            'condition_logic': condition_logic,
            'conditions': conditions_trace,
            'conditions_passed': conditions_passed,
            'guard_status': guard_status,
            'would_execute': would_execute,
            'note': 'Dry-run trace. No counters incremented, no actions executed.',
        }

    @classmethod
    def simulate_rule(cls, rule_id, historical_event_payload: dict) -> dict:
        """
        Admin-facing method — fetches the rule by id and returns an
        explanation against a historical event payload.

        Raises WorkflowRule.DoesNotExist if not found.
        """
        # Local import — explainer should remain importable outside Django.
        from apps.nexus_core.models import WorkflowRule

        rule = WorkflowRule.objects.all_tenants().get(id=rule_id)
        return cls.explain(rule, historical_event_payload)

    # ──────────────────────────────────────────────────────────────────
    # Internal — condition trace
    # ──────────────────────────────────────────────────────────────────

    @classmethod
    def _trace_conditions(
        cls,
        conditions: list,
        condition_logic: str,  # noqa: ARG003  (kept for symmetry / future use)
        payload: dict,
    ) -> list[dict]:
        """Evaluate each condition individually with a human-readable reason."""
        from apps.nexus_core.services.condition_evaluator import ConditionEvaluator

        trace: list[dict] = []
        for cond in conditions:
            entry: dict[str, Any] = {
                'condition_json': cond,
                'evaluation_result': None,
                'reason_if_false': '',
            }
            try:
                # Single-condition eval — reuse the evaluator's private
                # `_evaluate_single` so behaviour matches the runtime.
                result = ConditionEvaluator._evaluate_single(cond, payload)
                entry['evaluation_result'] = bool(result)
                if not result:
                    entry['reason_if_false'] = cls._describe_failure(cond, payload)
            except Exception as exc:
                entry['evaluation_result'] = 'Error'
                entry['reason_if_false'] = (
                    f'Exception during evaluation: {type(exc).__name__}: {exc}'
                )
                logger.debug(
                    'WorkflowExplainer: condition raised — cond=%s err=%s',
                    cond, exc,
                )
            trace.append(entry)
        return trace

    @staticmethod
    def _describe_failure(cond: dict, payload: dict) -> str:
        """Produce a human-readable reason for a single failed condition."""
        from apps.nexus_core.services.condition_evaluator import ConditionEvaluator

        field = cond.get('field', '')
        operator = cond.get('operator', '')
        expected = cond.get('value')

        if operator and operator not in ConditionEvaluator.SUPPORTED_OPERATORS:
            return f'Unknown operator: {operator!r}'

        actual = ConditionEvaluator._get_field(payload, field) if field else None

        if operator in ('is_null', 'not_null'):
            return (
                f'{field} is {"not null" if actual is not None else "null"}, '
                f'but operator {operator} expects the opposite'
            )

        if actual is None:
            return f'{field!r} not present in event payload (or resolves to null)'

        # Coerce values for display.
        try:
            actual_disp = actual if not isinstance(actual, (dict, list)) else repr(actual)
        except Exception:
            actual_disp = '<unprintable>'

        readable_op = {
            'equals': '==',
            'not_equals': '!=',
            'greater_than': '>',
            'less_than': '<',
            'greater_than_or_equal': '>=',
            'less_than_or_equal': '<=',
            'contains': 'contains',
            'in_list': 'in',
            'not_in_list': 'not in',
        }.get(operator, operator)

        return f'{field} ({actual_disp}) {readable_op} {expected!r} evaluated False'

    # ──────────────────────────────────────────────────────────────────
    # Internal — guard simulation (NO counter increments)
    # ──────────────────────────────────────────────────────────────────

    @staticmethod
    def _simulate_guard(rule, payload: dict) -> dict:
        """
        Mirror the checks inside workflow_guard.check_before_execute
        WITHOUT incrementing any counters.

        Returns {'would_trip': bool, 'reason_if_would_trip': str, 'detail': {...}}.
        """
        detail: dict = {}
        try:
            from apps.nexus_core.services.workflow_guard import _settings, _cache, _key_per_entity, _key_tenant_minute
        except Exception:
            return {
                'would_trip': False,
                'reason_if_would_trip': '',
                'detail': {'note': 'workflow_guard unavailable — skipped'},
            }

        cfg = _settings()
        cache = _cache()
        if cache is None:
            return {
                'would_trip': False,
                'reason_if_would_trip': '',
                'detail': {'note': 'cache unavailable — guard fail-open'},
            }

        tenant_id = str(getattr(getattr(rule, 'tenant', None), 'pk', '') or '')
        rule_id = str(getattr(rule, 'pk', '') or '')
        entity_type = payload.get('entity_type', '') or ''
        entity_id = str(payload.get('entity_id') or '')
        causation_depth = int(payload.get('causation_depth') or 0)

        # Causation depth
        max_depth = cfg.get('MAX_CAUSATION_CHAIN_DEPTH', 8)
        if causation_depth and causation_depth > max_depth:
            return {
                'would_trip': True,
                'reason_if_would_trip': 'CAUSATION_DEPTH_EXCEEDED',
                'detail': {'depth': causation_depth, 'limit': max_depth},
            }

        # Per-entity same-rule cap
        try:
            k_ent = _key_per_entity(tenant_id, rule_id, entity_type, entity_id or 'null')
            ent_count = int(cache.get(k_ent) or 0)
        except Exception:
            ent_count = 0
        limit_ent = cfg.get('MAX_SAME_RULE_PER_ENTITY_PER_HOUR', 10)
        if ent_count >= limit_ent:
            return {
                'would_trip': True,
                'reason_if_would_trip': 'SELF_REENTRY_LIMIT',
                'detail': {
                    'count': ent_count, 'limit': limit_ent,
                    'rule_id': rule_id,
                },
            }

        # Per-tenant per-minute cap
        from datetime import datetime, timezone as _tz
        minute_bucket = datetime.now(_tz.utc).strftime('%Y%m%d%H%M')
        try:
            k_tm = _key_tenant_minute(tenant_id, minute_bucket)
            tm_count = int(cache.get(k_tm) or 0)
        except Exception:
            tm_count = 0
        limit_tm = cfg.get('MAX_EXECUTIONS_PER_TENANT_PER_MINUTE', 500)
        if tm_count >= limit_tm:
            return {
                'would_trip': True,
                'reason_if_would_trip': 'TENANT_RATE_LIMIT',
                'detail': {'count': tm_count, 'limit': limit_tm},
            }

        detail = {
            'per_entity_count': ent_count,
            'per_entity_limit': limit_ent,
            'tenant_minute_count': tm_count,
            'tenant_minute_limit': limit_tm,
            'causation_depth': causation_depth,
            'causation_limit': max_depth,
        }
        return {
            'would_trip': False,
            'reason_if_would_trip': '',
            'detail': detail,
        }
