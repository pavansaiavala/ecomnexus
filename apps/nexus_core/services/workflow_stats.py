"""
UI-friendly WorkflowRule stats.

Aggregates WorkflowExecution rows for a single rule into the shape the
admin UI expects:

    {
      'rule_id': ...,
      'rule_name': ...,
      'executions_today': int,
      'executions_this_week': int,
      'last_triggered_at': iso8601 | None,
      'success_rate': float (0.0–1.0),
      'avg_duration_ms': float,
      'failure_count': int,
      'top_3_failure_reasons': [{'reason': str, 'count': int}, ...],
    }

All reads are tenant-scoped — caller must provide a rule whose tenant
matches `request.nexus_tenant`.
"""
from __future__ import annotations

import logging
from collections import Counter
from datetime import timedelta

logger = logging.getLogger(__name__)


def compute_rule_stats(rule, *, now=None) -> dict:
    """
    Build a stats dict for `rule`. Read-only — no writes.
    """
    from django.utils import timezone
    from django.db.models import Avg, Count, Q
    from apps.nexus_core.models import WorkflowExecution

    if now is None:
        now = timezone.now()
    start_of_day = now.replace(hour=0, minute=0, second=0, microsecond=0)
    start_of_week = start_of_day - timedelta(days=7)

    # Single queryset per time window — keep the DB hit count low.
    qs = WorkflowExecution.objects.all_tenants().filter(
        tenant=rule.tenant, rule=rule,
    )

    executions_today = qs.filter(created_at__gte=start_of_day).count()
    executions_this_week = qs.filter(created_at__gte=start_of_week).count()

    # Overall aggregates (over the last 30 days — caps unbounded growth
    # for ancient rules that have millions of executions).
    window_start = start_of_day - timedelta(days=30)
    window_qs = qs.filter(created_at__gte=window_start)

    totals = window_qs.aggregate(
        total=Count('id'),
        successes=Count('id', filter=Q(conditions_passed=True, had_failures=False)),
        failures=Count('id', filter=Q(had_failures=True)),
        avg_duration=Avg('total_duration_ms'),
    )

    total = totals.get('total') or 0
    successes = totals.get('successes') or 0
    failures = totals.get('failures') or 0
    success_rate = (successes / total) if total else 0.0
    avg_duration_ms = float(totals.get('avg_duration') or 0.0)

    # Top 3 failure reasons — pull from skip_reason where non-empty OR
    # from actions_executed where any action returned status=FAILED.
    reasons_counter: Counter = Counter()
    failure_window = window_qs.filter(
        Q(had_failures=True) | Q(skip_reason__gt=''),
    ).values('skip_reason', 'actions_executed')[:2000]  # cap scan cost

    for row in failure_window:
        skip = row.get('skip_reason') or ''
        if skip:
            # Strip leading category prefix for display (e.g. "GUARD: FOO" → "FOO")
            label = skip.split(':', 1)[-1].strip() or skip
            reasons_counter[label] += 1
            continue
        actions = row.get('actions_executed') or []
        for a in actions:
            if isinstance(a, dict) and a.get('status') == 'FAILED':
                err = (a.get('error') or '').strip() or 'Unknown failure'
                # Truncate to avoid huge labels.
                reasons_counter[err[:120]] += 1

    top_3 = [
        {'reason': reason, 'count': cnt}
        for reason, cnt in reasons_counter.most_common(3)
    ]

    last_triggered = None
    if rule.last_triggered_at:
        try:
            last_triggered = rule.last_triggered_at.isoformat()
        except Exception:
            last_triggered = str(rule.last_triggered_at)

    return {
        'rule_id': str(rule.pk),
        'rule_name': rule.name,
        'trigger_event': rule.trigger_event,
        'is_active': bool(rule.is_active),
        'executions_today': executions_today,
        'executions_this_week': executions_this_week,
        'last_triggered_at': last_triggered,
        'success_rate': round(success_rate, 4),
        'avg_duration_ms': round(avg_duration_ms, 2),
        'failure_count': failures,
        'top_3_failure_reasons': top_3,
        'window_days': 30,
    }
