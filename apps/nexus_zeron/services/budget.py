"""
Per-tenant AI cost budget enforcement.

Plans carry monthly AI spend caps (in paise). Every inference increments
a Redis counter for the current billing month; if the counter crosses
the cap, subsequent calls raise `AIBudgetExceeded` which the caller
should map to a 429 response or a rule-based fallback.

Plan caps (paise/month):
  STARTER     →     50,000 (₹500)
  GROWTH      →    200,000 (₹2,000)
  BUSINESS    →    500,000 (₹5,000)
  ENTERPRISE  →  enforcement disabled (fair-use)

Settings override: `settings.NEXUS_AI_PLAN_BUDGETS_PAISE` dict can
override per-plan caps without a deploy.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone

logger = logging.getLogger(__name__)


DEFAULT_BUDGETS_PAISE = {
    'STARTER': 50_000,
    'GROWTH': 200_000,
    'BUSINESS': 500_000,
    'ENTERPRISE': None,  # unlimited (fair-use)
}


class AIBudgetExceeded(Exception):
    """Raised when a tenant's monthly AI spend would exceed their plan cap."""

    def __init__(self, tenant_id, plan: str, spent_paise: int, cap_paise: int):
        self.tenant_id = tenant_id
        self.plan = plan
        self.spent_paise = spent_paise
        self.cap_paise = cap_paise
        super().__init__(
            f'AI budget exceeded for tenant={tenant_id} plan={plan}: '
            f'spent={spent_paise}, cap={cap_paise}'
        )


def _current_month_key() -> str:
    """Redis key suffix for current month in UTC (YYYYMM)."""
    now = datetime.now(timezone.utc)
    return f'{now.year:04d}{now.month:02d}'


def _cap_for_plan(plan: str) -> int | None:
    """Returns cap_paise for a plan name. None = unlimited."""
    try:
        from django.conf import settings
        overrides = getattr(settings, 'NEXUS_AI_PLAN_BUDGETS_PAISE', {}) or {}
        if plan in overrides:
            return overrides[plan]
    except Exception:
        pass
    return DEFAULT_BUDGETS_PAISE.get(plan, DEFAULT_BUDGETS_PAISE['STARTER'])


def _get_redis():
    try:
        from django.core.cache import cache
        return cache
    except Exception:
        return None


def _counter_key(tenant_id, month: str) -> str:
    return f'ai_budget:{tenant_id}:{month}'


def check_budget(tenant) -> None:
    """
    Raises AIBudgetExceeded if the tenant has already exceeded their cap
    for the current month. No-op for ENTERPRISE (None cap).

    Call BEFORE an inference to reject early.
    """
    plan = getattr(tenant, 'plan', None) or 'STARTER'
    cap = _cap_for_plan(plan)
    if cap is None:
        return  # unlimited

    cache = _get_redis()
    if cache is None:
        return  # Redis down — fail-open rather than block ops

    month = _current_month_key()
    key = _counter_key(tenant.pk, month)
    try:
        spent = int(cache.get(key) or 0)
    except Exception:
        spent = 0

    if spent >= cap:
        raise AIBudgetExceeded(tenant.pk, plan, spent, cap)


def record_spend(tenant, cost_paise: int) -> int:
    """
    Increment the tenant's monthly counter by cost_paise. Returns the new
    running total. Call AFTER each successful inference with the actual
    cost logged in AIDecisionLog.
    """
    if cost_paise <= 0:
        return 0

    cache = _get_redis()
    if cache is None:
        return 0

    month = _current_month_key()
    key = _counter_key(tenant.pk, month)
    try:
        # Django cache `incr` only works for pre-set keys; seed if missing
        current = cache.get(key)
        if current is None:
            cache.set(key, cost_paise, timeout=60 * 60 * 24 * 40)  # ~40 days
            return cost_paise
        new = int(current) + cost_paise
        cache.set(key, new, timeout=60 * 60 * 24 * 40)
        return new
    except Exception as exc:
        logger.warning('Failed to record AI spend for tenant=%s: %s', tenant.pk, exc)
        return 0


def remaining_budget(tenant) -> int | None:
    """
    Returns remaining paise for the current month. None = unlimited.
    """
    plan = getattr(tenant, 'plan', None) or 'STARTER'
    cap = _cap_for_plan(plan)
    if cap is None:
        return None
    cache = _get_redis()
    if cache is None:
        return cap
    month = _current_month_key()
    key = _counter_key(tenant.pk, month)
    try:
        spent = int(cache.get(key) or 0)
    except Exception:
        spent = 0
    return max(0, cap - spent)
