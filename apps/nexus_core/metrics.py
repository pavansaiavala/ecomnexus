"""
Custom Prometheus metrics for Nexus business events.
Import and use these in views/signals to track business KPIs.

These complement the MetricsRegistry in observability/metrics.py which owns
HTTP and infrastructure counters. This module exposes named metric objects
that callers can use directly without going through the registry wrapper.
"""
try:
    from prometheus_client import Counter, Histogram, Gauge

    orders_created_total = Counter(
        'nexus_orders_created_total',
        'Total orders created',
        ['channel', 'payment_method'],
    )
    orders_status_transitions_total = Counter(
        'nexus_orders_status_transitions_total',
        'Order status transitions',
        ['from_status', 'to_status'],
    )
    fraud_score_histogram = Histogram(
        'nexus_fraud_score',
        'Distribution of fraud scores',
        buckets=[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100],
    )
    ai_inference_duration_seconds = Histogram(
        'nexus_ai_inference_duration_seconds',
        'AI inference latency',
        ['feature', 'model'],
    )
    active_tenants = Gauge(
        'nexus_active_tenants',
        'Number of active tenants',
    )
    inventory_low_stock_skus = Gauge(
        'nexus_inventory_low_stock_skus',
        'SKUs with qty_available < 10',
    )

except ImportError:
    # prometheus_client not installed — provide no-op stubs so import sites
    # never need try/except.
    class _NoOp:
        def labels(self, **kwargs):
            return self

        def inc(self, *a, **kw):
            pass

        def observe(self, *a, **kw):
            pass

        def set(self, *a, **kw):
            pass

    orders_created_total = _NoOp()
    orders_status_transitions_total = _NoOp()
    fraud_score_histogram = _NoOp()
    ai_inference_duration_seconds = _NoOp()
    active_tenants = _NoOp()
    inventory_low_stock_skus = _NoOp()
