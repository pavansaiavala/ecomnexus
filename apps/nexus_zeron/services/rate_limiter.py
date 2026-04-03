"""
Per-tenant AI rate limiting enforced in Redis.

Default limits:
  - 200 requests/hour
  - 500,000 tokens/day
  - Enterprise: custom limits via TenantSettings
"""

import logging

from django.core.cache import cache
from django.utils import timezone

logger = logging.getLogger(__name__)

DEFAULT_HOURLY_REQUESTS = 200
DEFAULT_DAILY_TOKENS = 500_000


def _get_tenant_limits(tenant) -> tuple[int, int]:
    """Get rate limits for a tenant. Enterprise tenants may have custom limits."""
    from apps.nexus_core.models import TenantSettings

    hourly = TenantSettings.get(tenant, 'ai_hourly_request_limit')
    daily = TenantSettings.get(tenant, 'ai_daily_token_limit')

    return (
        int(hourly) if hourly else DEFAULT_HOURLY_REQUESTS,
        int(daily) if daily else DEFAULT_DAILY_TOKENS,
    )


def check_rate_limit(tenant) -> tuple[bool, str]:
    """
    Check if tenant is within rate limits.
    Returns (allowed: bool, reason: str).
    Uses Redis for fast lookups.
    """
    tenant_id = str(tenant.id)
    now = timezone.now()

    # Hourly request count
    hour_key = f"zeron:rate:{tenant_id}:req:{now.strftime('%Y%m%d%H')}"
    hourly_count = cache.get(hour_key, 0)

    # Daily token count
    day_key = f"zeron:rate:{tenant_id}:tok:{now.strftime('%Y%m%d')}"
    daily_tokens = cache.get(day_key, 0)

    max_hourly, max_daily_tokens = _get_tenant_limits(tenant)

    if hourly_count >= max_hourly:
        return False, f"Hourly request limit reached ({max_hourly}/hour)"

    if daily_tokens >= max_daily_tokens:
        return False, f"Daily token limit reached ({max_daily_tokens}/day)"

    return True, ''


def record_usage(tenant, tokens_used: int) -> None:
    """Record a request and token usage against the tenant's rate limit counters."""
    tenant_id = str(tenant.id)
    now = timezone.now()

    hour_key = f"zeron:rate:{tenant_id}:req:{now.strftime('%Y%m%d%H')}"
    day_key = f"zeron:rate:{tenant_id}:tok:{now.strftime('%Y%m%d')}"

    try:
        # Increment hourly request count (expire in 2 hours)
        current_req = cache.get(hour_key, 0)
        cache.set(hour_key, current_req + 1, timeout=7200)

        # Increment daily token count (expire in 48 hours)
        current_tok = cache.get(day_key, 0)
        cache.set(day_key, current_tok + tokens_used, timeout=172800)
    except Exception:
        logger.exception("Failed to record rate limit usage for tenant %s", tenant_id)


def get_usage(tenant) -> dict:
    """Get current usage stats for a tenant."""
    tenant_id = str(tenant.id)
    now = timezone.now()

    hour_key = f"zeron:rate:{tenant_id}:req:{now.strftime('%Y%m%d%H')}"
    day_key = f"zeron:rate:{tenant_id}:tok:{now.strftime('%Y%m%d')}"

    max_hourly, max_daily_tokens = _get_tenant_limits(tenant)

    return {
        'hourly_requests': cache.get(hour_key, 0),
        'hourly_limit': max_hourly,
        'daily_tokens': cache.get(day_key, 0),
        'daily_token_limit': max_daily_tokens,
    }
