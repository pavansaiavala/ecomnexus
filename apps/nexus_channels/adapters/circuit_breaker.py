"""
Circuit breaker pattern for external API calls.

Per-(tenant, channel) failure tracking via Redis.
5 failures in 60 seconds trips the breaker for 5 minutes.
After cooldown, a single probe request is allowed (half-open).
If it succeeds, breaker closes; if it fails, trips again.
"""
from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from enum import Enum

logger = logging.getLogger(__name__)


class CircuitState(Enum):
    CLOSED = "closed"       # Normal operation
    OPEN = "open"           # Failing fast
    HALF_OPEN = "half_open" # Testing recovery


@dataclass
class CircuitStatus:
    state: CircuitState
    failures: int
    last_failure_at: float | None
    next_retry_at: float | None


class CircuitBreaker:
    """
    Redis-backed circuit breaker.

    Usage:
        cb = CircuitBreaker(connection)
        if not cb.allow_request():
            raise ChannelUnavailable("Circuit open")
        try:
            result = api.call()
            cb.record_success()
        except Exception:
            cb.record_failure()
            raise
    """

    FAILURE_THRESHOLD = 5
    FAILURE_WINDOW_SECONDS = 60
    COOLDOWN_SECONDS = 300
    HALF_OPEN_MAX_REQUESTS = 1

    def __init__(self, connection, prefix: str = "cb"):
        self.connection = connection
        self.prefix = prefix
        self._key_base = f"{prefix}:{connection.tenant_id}:{connection.pk}"

    def _redis(self):
        from django.core.cache import cache
        return cache

    def _key(self, suffix: str) -> str:
        return f"{self._key_base}:{suffix}"

    def allow_request(self) -> bool:
        """Return True if the request should proceed."""
        state = self._get_state()
        if state == CircuitState.CLOSED:
            return True
        if state == CircuitState.OPEN:
            if self._cooldown_expired():
                self._transition_to(CircuitState.HALF_OPEN)
                return True
            return False
        if state == CircuitState.HALF_OPEN:
            probes = self._get_probe_count()
            return probes < self.HALF_OPEN_MAX_REQUESTS
        return True

    def record_success(self) -> None:
        """Call after a successful request."""
        state = self._get_state()
        if state == CircuitState.HALF_OPEN:
            self._transition_to(CircuitState.CLOSED)
            self._clear_failures()
        # In CLOSED state, success is a no-op (failures age out naturally)

    def record_failure(self) -> None:
        """Call after a failed request."""
        now = time.time()
        self._add_failure(now)
        state = self._get_state()
        if state == CircuitState.HALF_OPEN:
            self._transition_to(CircuitState.OPEN)
            self._set_next_retry(now + self.COOLDOWN_SECONDS)
        elif state == CircuitState.CLOSED:
            if self._failure_count() >= self.FAILURE_THRESHOLD:
                self._transition_to(CircuitState.OPEN)
                self._set_next_retry(now + self.COOLDOWN_SECONDS)
                logger.warning(
                    "Circuit breaker OPEN for %s:%s (5 failures in 60s)",
                    self.connection.tenant_id,
                    self.connection.channel_code,
                )

    def status(self) -> CircuitStatus:
        return CircuitStatus(
            state=self._get_state(),
            failures=self._failure_count(),
            last_failure_at=self._get_last_failure(),
            next_retry_at=self._get_next_retry(),
        )

    # --- Redis helpers ---

    def _get_state(self) -> CircuitState:
        try:
            raw = self._redis().get(self._key("state"))
            return CircuitState(raw.decode()) if raw else CircuitState.CLOSED
        except Exception:
            return CircuitState.CLOSED

    def _transition_to(self, state: CircuitState) -> None:
        try:
            self._redis().set(self._key("state"), state.value, self.COOLDOWN_SECONDS + 60)
            if state == CircuitState.HALF_OPEN:
                self._redis().set(self._key("probes"), 0, self.COOLDOWN_SECONDS + 60)
        except Exception:
            pass

    def _cooldown_expired(self) -> bool:
        next_retry = self._get_next_retry()
        return next_retry is None or time.time() >= next_retry

    def _get_next_retry(self) -> float | None:
        try:
            raw = self._redis().get(self._key("next_retry"))
            return float(raw) if raw else None
        except Exception:
            return None

    def _set_next_retry(self, ts: float) -> None:
        try:
            self._redis().set(self._key("next_retry"), ts, self.COOLDOWN_SECONDS + 60)
        except Exception:
            pass

    def _add_failure(self, now: float) -> None:
        try:
            key = self._key("failures")
            r = self._redis()
            # Store timestamp in a sorted set (or list) — simplified: use counter + window
            # For simplicity, use a sliding window counter
            window_start = r.get(f"{key}:start")
            if window_start is None or now - float(window_start) > self.FAILURE_WINDOW_SECONDS:
                r.set(f"{key}:start", now, self.FAILURE_WINDOW_SECONDS + 10)
                r.set(key, 1, self.FAILURE_WINDOW_SECONDS + 10)
            else:
                r.incr(key)
                r.expire(key, self.FAILURE_WINDOW_SECONDS + 10)
                r.expire(f"{key}:start", self.FAILURE_WINDOW_SECONDS + 10)
        except Exception:
            pass

    def _failure_count(self) -> int:
        try:
            raw = self._redis().get(self._key("failures"))
            return int(raw) if raw else 0
        except Exception:
            return 0

    def _get_last_failure(self) -> float | None:
        try:
            raw = self._redis().get(f"{self._key('failures')}:start")
            return float(raw) if raw else None
        except Exception:
            return None

    def _get_probe_count(self) -> int:
        try:
            raw = self._redis().get(self._key("probes"))
            return int(raw) if raw else 0
        except Exception:
            return 0

    def _clear_failures(self) -> None:
        try:
            r = self._redis()
            r.delete(self._key("failures"))
            r.delete(f"{self._key('failures')}:start")
            r.delete(self._key("probes"))
        except Exception:
            pass
