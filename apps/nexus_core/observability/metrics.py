"""
Prometheus metrics. Exposed at /api/metrics/.

All counters/gauges/histograms are optional — if `prometheus_client`
isn't installed, we return a no-op Recorder so call sites don't
need try/except everywhere.

Usage:
    from apps.nexus_core.observability.metrics import metrics

    metrics.counter('orders_created_total', tenant=tenant_id).inc()
    with metrics.timer('order_create_latency_seconds').time():
        …work…
    metrics.gauge('celery_queue_depth').set(q.count())
"""
from __future__ import annotations

import logging
import time
from contextlib import contextmanager
from typing import Optional

logger = logging.getLogger(__name__)

try:
    from prometheus_client import (  # type: ignore
        Counter, Gauge, Histogram, CollectorRegistry,
        generate_latest, CONTENT_TYPE_LATEST,
    )
    _PROM_AVAILABLE = True
except ImportError:
    _PROM_AVAILABLE = False
    CONTENT_TYPE_LATEST = 'text/plain; version=0.0.4; charset=utf-8'
    generate_latest = lambda *_a, **_kw: b''  # noqa: E731


class _NoopRecorder:
    """Stand-in for missing prometheus_client."""
    def inc(self, *a, **kw): pass
    def dec(self, *a, **kw): pass
    def set(self, *a, **kw): pass
    def observe(self, *a, **kw): pass
    def time(self):
        @contextmanager
        def _ctx():
            yield
        return _ctx()
    def labels(self, *a, **kw):
        return self


class MetricsRegistry:
    """
    Centralized registry. Instantiate once at module load.

    Naming convention: domain_subject_unit_status (snake_case).
    Labels: tenant, module, operation, status (sparingly — every label
    multiplies cardinality).
    """

    def __init__(self):
        self._available = _PROM_AVAILABLE
        self._registry = None
        self._counters: dict = {}
        self._gauges: dict = {}
        self._histograms: dict = {}
        if _PROM_AVAILABLE:
            self._registry = CollectorRegistry()
            self._bootstrap_core_metrics()

    def _bootstrap_core_metrics(self) -> None:
        """Pre-register the metrics we know we'll use so Grafana dashboards
        have stable names even before first increment."""
        C = Counter
        H = Histogram
        G = Gauge
        reg = self._registry

        # HTTP / API
        self._counters['http_requests_total'] = C(
            'http_requests_total',
            'Total HTTP requests',
            ['method', 'endpoint', 'status_code'],
            registry=reg,
        )
        self._histograms['http_request_duration_seconds'] = H(
            'http_request_duration_seconds',
            'HTTP request latency',
            ['method', 'endpoint'],
            registry=reg,
        )

        # Business — orders
        self._counters['orders_created_total'] = C(
            'orders_created_total',
            'Orders created',
            ['tenant', 'channel'],
            registry=reg,
        )
        self._counters['orders_cancelled_total'] = C(
            'orders_cancelled_total',
            'Orders cancelled',
            ['tenant', 'reason'],
            registry=reg,
        )
        self._counters['revenue_paise_total'] = C(
            'revenue_paise_total',
            'Revenue recognized in paise',
            ['tenant', 'channel'],
            registry=reg,
        )

        # Payments
        self._counters['payments_captured_total'] = C(
            'payments_captured_total',
            'Payments captured',
            ['tenant', 'gateway'],
            registry=reg,
        )
        self._counters['refunds_initiated_total'] = C(
            'refunds_initiated_total',
            'Refunds initiated',
            ['tenant', 'gateway'],
            registry=reg,
        )

        # AI
        self._counters['ai_inferences_total'] = C(
            'ai_inferences_total',
            'AI inferences by provider/feature',
            ['tenant', 'provider', 'feature', 'status'],
            registry=reg,
        )
        self._counters['ai_cost_paise_total'] = C(
            'ai_cost_paise_total',
            'AI spend in paise',
            ['tenant', 'provider', 'feature'],
            registry=reg,
        )
        self._histograms['ai_latency_seconds'] = H(
            'ai_latency_seconds',
            'AI inference latency',
            ['provider', 'feature'],
            registry=reg,
        )

        # Celery / queues
        self._gauges['celery_queue_depth'] = G(
            'celery_queue_depth',
            'Celery queue depth by queue name',
            ['queue'],
            registry=reg,
        )
        self._counters['celery_task_failures_total'] = C(
            'celery_task_failures_total',
            'Celery task failures',
            ['task_name'],
            registry=reg,
        )

        # Workflow engine
        self._counters['workflow_executions_total'] = C(
            'workflow_executions_total',
            'Workflow rule executions',
            ['tenant', 'rule_id', 'status'],
            registry=reg,
        )
        self._counters['workflow_guard_trips_total'] = C(
            'workflow_guard_trips_total',
            'Workflow loop/rate-limit guard trips',
            ['tenant', 'reason'],
            registry=reg,
        )

        # Webhooks
        self._counters['webhook_rejections_total'] = C(
            'webhook_rejections_total',
            'Webhook signature / validation rejections',
            ['source', 'reason'],
            registry=reg,
        )

        # Channels
        self._gauges['channel_connection_health'] = G(
            'channel_connection_health',
            '1 if channel connection healthy else 0',
            ['tenant', 'channel'],
            registry=reg,
        )

    # Public helpers ------------------------------------------------

    def counter(self, name: str, **labels):
        if not self._available or name not in self._counters:
            return _NoopRecorder()
        if not labels:
            return self._counters[name]
        return self._counters[name].labels(**labels)

    def gauge(self, name: str, **labels):
        if not self._available or name not in self._gauges:
            return _NoopRecorder()
        if not labels:
            return self._gauges[name]
        return self._gauges[name].labels(**labels)

    def histogram(self, name: str, **labels):
        if not self._available or name not in self._histograms:
            return _NoopRecorder()
        if not labels:
            return self._histograms[name]
        return self._histograms[name].labels(**labels)

    def timer(self, histogram_name: str, **labels):
        h = self.histogram(histogram_name, **labels)
        return h.time() if hasattr(h, 'time') else _NoopRecorder().time()

    def render(self) -> tuple[bytes, str]:
        """Return (body, content_type) for the /metrics endpoint."""
        if not self._available or self._registry is None:
            return b'', CONTENT_TYPE_LATEST
        return generate_latest(self._registry), CONTENT_TYPE_LATEST


# Singleton
metrics = MetricsRegistry()
