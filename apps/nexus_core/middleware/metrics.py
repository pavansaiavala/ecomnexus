"""
MetricsMiddleware — records HTTP request counts + latency into
the Prometheus registry.

Keeps endpoint labels bounded: strips UUIDs and numeric IDs from the
path so cardinality stays manageable.
"""
from __future__ import annotations

import re
import time

# Match UUIDs and long numeric IDs; replace with placeholders
_UUID_RE = re.compile(
    r'/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'
)
_INT_RE = re.compile(r'/\d{2,}')


def _normalise_path(path: str) -> str:
    path = _UUID_RE.sub('/{id}', path)
    path = _INT_RE.sub('/{id}', path)
    if len(path) > 120:
        path = path[:120] + '…'
    return path


class MetricsMiddleware:
    """Lightweight HTTP metrics recorder. Safe to run in every env."""

    def __init__(self, get_response):
        self.get_response = get_response
        try:
            from apps.nexus_core.observability.metrics import metrics
            self._metrics = metrics
        except Exception:
            self._metrics = None

    def __call__(self, request):
        start = time.monotonic()
        response = self.get_response(request)
        if self._metrics is None:
            return response
        try:
            elapsed = time.monotonic() - start
            endpoint = _normalise_path(request.path or '')
            method = request.method or 'UNKNOWN'
            status_code = str(getattr(response, 'status_code', 0))

            self._metrics.counter(
                'http_requests_total',
                method=method, endpoint=endpoint, status_code=status_code,
            ).inc()
            self._metrics.histogram(
                'http_request_duration_seconds',
                method=method, endpoint=endpoint,
            ).observe(elapsed)
        except Exception:  # pragma: no cover — never break a response
            pass
        return response
