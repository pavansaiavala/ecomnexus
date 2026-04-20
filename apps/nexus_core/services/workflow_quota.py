"""
Per-tenant workflow execution quota.

Two quotas, stored as TenantSettings keys (no new model — simpler
to roll back, instantly reconfigurable, no migration required):

    workflow:max_executions_per_day      (int)
    workflow:max_concurrent_rules        (int)

Defaults per plan:
    STARTER    =    1_000 / day
    GROWTH     =   10_000 / day
    BUSINESS   =   50_000 / day
    ENTERPRISE =  unlimited (sentinel: None / -1)

Call `check_quota(tenant)` BEFORE `workflow_guard.check_before_execute`
inside `consume_event_bus`. Raises QuotaExceeded on failure.
"""
from __future__ import annotations

import logging
from typing import Optional

logger = logging.getLogger(__name__)


# Sentinel for "no limit" (used for ENTERPRISE plan)
UNLIMITED = -1


PLAN_DEFAULTS = {
    'STARTER':    {'max_executions_per_day': 1_000,  'max_concurrent_rules': 25},
    'GROWTH':     {'max_executions_per_day': 10_000, 'max_concurrent_rules': 100},
    'BUSINESS':   {'max_executions_per_day': 50_000, 'max_concurrent_rules': 500},
    'ENTERPRISE': {'max_executions_per_day': UNLIMITED, 'max_concurrent_rules': UNLIMITED},
}


class QuotaExceeded(Exception):
    """Raised when a workflow execution would exceed the tenant's quota."""
    def __init__(self, reason: str, detail: Optional[dict] = None):
        self.reason = reason
        self.detail = detail or {}
        super().__init__(reason)


def _plan_default(tenant, key: str) -> int:
    plan = getattr(tenant, 'plan', 'STARTER') or 'STARTER'
    return PLAN_DEFAULTS.get(plan, PLAN_DEFAULTS['STARTER']).get(key, 1_000)


def get_daily_limit(tenant) -> int:
    """Return the tenant's max_executions_per_day, honouring overrides."""
    from apps.nexus_core.models import TenantSettings

    override = TenantSettings.get(tenant, 'workflow:max_executions_per_day', None)
    if override is None or override == '':
        return _plan_default(tenant, 'max_executions_per_day')
    try:
        return int(override)
    except (TypeError, ValueError):
        return _plan_default(tenant, 'max_executions_per_day')


def get_concurrent_rule_limit(tenant) -> int:
    """Return the tenant's max_concurrent_rules (active rules cap)."""
    from apps.nexus_core.models import TenantSettings

    override = TenantSettings.get(tenant, 'workflow:max_concurrent_rules', None)
    if override is None or override == '':
        return _plan_default(tenant, 'max_concurrent_rules')
    try:
        return int(override)
    except (TypeError, ValueError):
        return _plan_default(tenant, 'max_concurrent_rules')


def count_executions_today(tenant) -> int:
    """Count WorkflowExecution rows created today for `tenant` (UTC)."""
    from django.utils import timezone
    from apps.nexus_core.models import WorkflowExecution

    now = timezone.now()
    start_of_day = now.replace(hour=0, minute=0, second=0, microsecond=0)
    # Use all_tenants() because call-sites may not have current_tenant set.
    return WorkflowExecution.objects.all_tenants().filter(
        tenant=tenant,
        created_at__gte=start_of_day,
    ).count()


def check_quota(tenant) -> None:
    """
    Raise QuotaExceeded if today's WorkflowExecution count for `tenant`
    has reached/exceeded the configured daily limit.

    No-op for ENTERPRISE / UNLIMITED.
    """
    limit = get_daily_limit(tenant)
    if limit is None or limit == UNLIMITED or limit < 0:
        return  # unlimited

    used = count_executions_today(tenant)
    if used >= limit:
        # Best-effort metric
        try:
            from apps.nexus_core.observability.metrics import metrics
            metrics.counter(
                'workflow_quota_exceeded_total',
                tenant=str(tenant.pk), plan=getattr(tenant, 'plan', ''),
            ).inc()
        except Exception:
            pass

        raise QuotaExceeded(
            'DAILY_EXECUTION_QUOTA_EXCEEDED',
            {
                'used': used,
                'limit': limit,
                'plan': getattr(tenant, 'plan', ''),
                'tenant_id': str(getattr(tenant, 'pk', '') or ''),
            },
        )


def quota_snapshot(tenant) -> dict:
    """Return a read-only snapshot for UI / admin reporting."""
    limit_day = get_daily_limit(tenant)
    limit_concurrent = get_concurrent_rule_limit(tenant)
    used_today = count_executions_today(tenant)

    return {
        'plan': getattr(tenant, 'plan', ''),
        'max_executions_per_day': 'unlimited' if limit_day == UNLIMITED else limit_day,
        'executions_today': used_today,
        'remaining_today': (
            None if limit_day == UNLIMITED else max(0, limit_day - used_today)
        ),
        'max_concurrent_rules': (
            'unlimited' if limit_concurrent == UNLIMITED else limit_concurrent
        ),
    }
