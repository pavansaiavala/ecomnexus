"""
Per-(tenant, channel) token-bucket rate limiter.
"""
from __future__ import annotations

import time
from dataclasses import dataclass


@dataclass
class RateLimitStatus:
    allowed: bool
    remaining: int
    retry_after_seconds: float = 0.0


class ChannelRateLimiter:
    """
    Simple Redis-backed token bucket. Falls back to in-process memory when
    Redis is unavailable.

    Usage:
        limiter = ChannelRateLimiter(connection)
        status = limiter.check(endpoint='push_inventory', max_per_minute=60)
        if not status.allowed:
            time.sleep(status.retry_after_seconds)
    """

    _fallback: dict = {}

    def __init__(self, connection):
        self.connection = connection

    def _key(self, endpoint: str) -> str:
        return f"chrl:{self.connection.tenant_id}:{self.connection.pk}:{endpoint}"

    def check(self, endpoint: str, max_per_minute: int) -> RateLimitStatus:
        now = time.time()
        key = self._key(endpoint)
        try:
            from django.core.cache import cache
            window_start = cache.get(f"{key}:start") or now
            count = int(cache.get(key) or 0)
            if now - window_start >= 60:
                cache.set(f"{key}:start", now, 120)
                cache.set(key, 1, 120)
                return RateLimitStatus(allowed=True, remaining=max_per_minute - 1)
            if count >= max_per_minute:
                retry = 60 - (now - window_start)
                return RateLimitStatus(allowed=False, remaining=0, retry_after_seconds=retry)
            cache.set(key, count + 1, 120)
            return RateLimitStatus(allowed=True, remaining=max_per_minute - (count + 1))
        except Exception:
            state = self._fallback.setdefault(key, {'start': now, 'count': 0})
            if now - state['start'] >= 60:
                state['start'] = now
                state['count'] = 0
            if state['count'] >= max_per_minute:
                return RateLimitStatus(allowed=False, remaining=0,
                                       retry_after_seconds=60 - (now - state['start']))
            state['count'] += 1
            return RateLimitStatus(allowed=True, remaining=max_per_minute - state['count'])
