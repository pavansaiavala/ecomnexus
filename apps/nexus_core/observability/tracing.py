"""
OpenTelemetry bootstrap.

Call `init_tracing()` from apps.nexus_core.apps.NexusCoreConfig.ready() — but
only when settings.NEXUS_OTEL_ENABLED is True AND opentelemetry is
installed. Otherwise it's a no-op.

Supports three exporters via settings.OTEL_EXPORTER:
  - 'otlp'   → OTLP gRPC to settings.OTEL_EXPORTER_OTLP_ENDPOINT
  - 'console' → stdout (dev)
  - 'none'   → no exporter (useful for unit tests)

Auto-instruments:
  - Django HTTP
  - PostgreSQL (psycopg2)
  - Redis
  - Celery tasks
  - `requests` outbound HTTP
"""
from __future__ import annotations

import logging

logger = logging.getLogger(__name__)


def init_tracing() -> bool:
    """Idempotent. Returns True if tracing was initialised."""
    try:
        from django.conf import settings
    except Exception:
        return False

    if not getattr(settings, 'NEXUS_OTEL_ENABLED', False):
        return False

    try:
        from opentelemetry import trace
        from opentelemetry.sdk.resources import Resource, SERVICE_NAME
        from opentelemetry.sdk.trace import TracerProvider
        from opentelemetry.sdk.trace.export import (
            BatchSpanProcessor, ConsoleSpanExporter,
        )
    except ImportError:
        logger.info('opentelemetry-sdk not installed — skipping tracing init')
        return False

    resource = Resource.create({
        SERVICE_NAME: getattr(settings, 'OTEL_SERVICE_NAME', 'nexus-oms'),
        'deployment.environment': getattr(settings, 'DJANGO_ENV', 'development') or 'development',
    })
    provider = TracerProvider(resource=resource)

    exporter_kind = (getattr(settings, 'OTEL_EXPORTER', '') or 'none').lower()
    if exporter_kind == 'otlp':
        try:
            from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import (  # type: ignore
                OTLPSpanExporter,
            )
            endpoint = getattr(settings, 'OTEL_EXPORTER_OTLP_ENDPOINT', 'http://localhost:4317')
            provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter(endpoint=endpoint, insecure=True)))
        except ImportError:
            logger.warning('OTLP exporter not installed; falling back to console')
            provider.add_span_processor(BatchSpanProcessor(ConsoleSpanExporter()))
    elif exporter_kind == 'console':
        provider.add_span_processor(BatchSpanProcessor(ConsoleSpanExporter()))
    # 'none' → no exporter

    trace.set_tracer_provider(provider)

    # Auto-instrumentation — each is independently optional
    _maybe_instrument('opentelemetry.instrumentation.django', 'DjangoInstrumentor')
    _maybe_instrument('opentelemetry.instrumentation.psycopg2', 'Psycopg2Instrumentor')
    _maybe_instrument('opentelemetry.instrumentation.redis', 'RedisInstrumentor')
    _maybe_instrument('opentelemetry.instrumentation.celery', 'CeleryInstrumentor')
    _maybe_instrument('opentelemetry.instrumentation.requests', 'RequestsInstrumentor')

    logger.info('OpenTelemetry tracing initialised (exporter=%s)', exporter_kind)
    return True


def _maybe_instrument(module_path: str, class_name: str) -> None:
    try:
        module = __import__(module_path, fromlist=[class_name])
        cls = getattr(module, class_name)
        cls().instrument()
        logger.debug('OTel instrumented: %s', class_name)
    except ImportError:
        pass
    except Exception as exc:
        logger.warning('OTel instrumentation %s failed: %s', class_name, exc)
