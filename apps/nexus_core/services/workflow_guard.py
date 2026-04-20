"""
Workflow loop + runaway protection.

Protects against three classes of runaway workflow:

  1. **Self-reentry loop** — rule A fires on `order.status_changed`, its
     action flips the order to a status that re-emits `order.status_changed`,
     which fires rule A again. Detected by tracking per-(rule, entity)
     execution count inside a sliding window.

  2. **Cross-rule cycle** — rule A writes event E1; rule B watches E1 and
     writes E2; rule C watches E2 and writes E1. Detected by tracking the
     causation chain depth per root event.

  3. **Per-tenant runaway** — a buggy rule fires thousands of times per
     minute. Detected by a tenant-wide execution-per-minute quota.

Quotas (defaults, overridable via settings.NEXUS_WORKFLOW_GUARD):
  - MAX_SAME_RULE_PER_ENTITY_PER_HOUR = 10
  - MAX_CAUSATION_CHAIN_DEPTH = 8
  - MAX_EXECUTIONS_PER_TENANT_PER_MINUTE = 500

Stored in Redis so guards survive restart and share across workers.
"""
from __future__ import annotations

import logging
from typing import Optional

logger = logging.getLogger(__name__)


DEFAULTS = {
    'MAX_SAME_RULE_PER_ENTITY_PER_HOUR': 10,
    'MAX_CAUSATION_CHAIN_DEPTH': 8,
    'MAX_EXECUTIONS_PER_TENANT_PER_MINUTE': 500,
}


class WorkflowGuardTripped(Exception):
    """Raised when a workflow execution would violate a guard."""
    def __init__(self, reason: str, detail: Optional[dict] = None):
        self.reason = reason
        self.detail = detail or {}
        super().__init__(reason)


def _settings() -> dict:
    try:
        from django.conf import settings
        return {**DEFAULTS, **(getattr(settings, 'NEXUS_WORKFLOW_GUARD', {}) or {})}
    except Exception:
        return dict(DEFAULTS)


def _cache():
    try:
        from django.core.cache import cache
        return cache
    except Exception:
        return None


def _key_per_entity(tenant_id, rule_id, entity_type: str, entity_id: str) -> str:
    return f'wfg:ent:{tenant_id}:{rule_id}:{entity_type}:{entity_id}'


def _key_tenant_minute(tenant_id, minute_bucket: str) -> str:
    return f'wfg:tm:{tenant_id}:{minute_bucket}'


def check_before_execute(
    tenant_id,
    rule_id,
    entity_type: str,
    entity_id: str,
    causation_depth: int = 0,
) -> None:
    """
    Raises WorkflowGuardTripped if the execution would violate a guard.
    Otherwise returns None and increments the relevant counters.
    """
    cfg = _settings()
    cache = _cache()
    if cache is None:
        return  # fail-open if Redis is down

    # Causation chain cap
    max_depth = cfg['MAX_CAUSATION_CHAIN_DEPTH']
    if causation_depth and causation_depth > max_depth:
        _record_trip(tenant_id, 'CAUSATION_DEPTH_EXCEEDED')
        raise WorkflowGuardTripped(
            'CAUSATION_DEPTH_EXCEEDED',
            {'depth': causation_depth, 'limit': max_depth},
        )

    # Per-entity same-rule cap
    k_ent = _key_per_entity(tenant_id, rule_id, entity_type, entity_id or 'null')
    try:
        ent_count = int(cache.get(k_ent) or 0)
    except Exception:
        ent_count = 0
    limit_ent = cfg['MAX_SAME_RULE_PER_ENTITY_PER_HOUR']
    if ent_count >= limit_ent:
        _record_trip(tenant_id, 'SELF_REENTRY_LIMIT')
        raise WorkflowGuardTripped(
            'SELF_REENTRY_LIMIT',
            {'count': ent_count, 'limit': limit_ent, 'rule_id': str(rule_id)},
        )

    # Per-tenant per-minute cap
    from datetime import datetime, timezone as _tz
    now = datetime.now(_tz.utc)
    minute_bucket = now.strftime('%Y%m%d%H%M')
    k_tm = _key_tenant_minute(tenant_id, minute_bucket)
    try:
        tm_count = int(cache.get(k_tm) or 0)
    except Exception:
        tm_count = 0
    limit_tm = cfg['MAX_EXECUTIONS_PER_TENANT_PER_MINUTE']
    if tm_count >= limit_tm:
        _record_trip(tenant_id, 'TENANT_RATE_LIMIT')
        raise WorkflowGuardTripped(
            'TENANT_RATE_LIMIT',
            {'count': tm_count, 'limit': limit_tm},
        )

    # All checks passed — increment counters (best-effort)
    try:
        cache.set(k_ent, ent_count + 1, timeout=3600)  # 1h window
        cache.set(k_tm, tm_count + 1, timeout=120)     # 2 min window
    except Exception:
        pass


def _record_trip(tenant_id, reason: str) -> None:
    """Best-effort Prometheus counter bump for a guard trip."""
    try:
        from apps.nexus_core.observability.metrics import metrics
        metrics.counter(
            'workflow_guard_trips_total',
            tenant=str(tenant_id), reason=reason,
        ).inc()
    except Exception:
        pass
