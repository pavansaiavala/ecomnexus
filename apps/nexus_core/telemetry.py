"""
OpenTelemetry setup. Call configure_otel() once at startup (apps.py ready() hook).
Instruments Django, Celery, and psycopg2 automatically.
Exports to OTLP endpoint (Jaeger, Tempo, etc.) if configured.
No-ops cleanly if opentelemetry packages are not installed.

This module complements the existing observability/tracing.py which honours
NEXUS_OTEL_ENABLED. configure_otel() is a lightweight wrapper that reads
OTEL_SERVICE_NAME and OTEL_EXPORTER_OTLP_ENDPOINT directly from the
environment, suitable for always-on tracing in container deployments.
"""
from __future__ import annotations
import logging
import os

logger = logging.getLogger(__name__)


def configure_otel() -> None:
    """Idempotent OTel bootstrap. No-ops if SDK not installed."""
    try:
        from opentelemetry import trace
        from opentelemetry.sdk.trace import TracerProvider
        from opentelemetry.sdk.trace.export import BatchSpanProcessor
        from opentelemetry.sdk.resources import Resource, SERVICE_NAME
    except ImportError:
        logger.debug('opentelemetry-sdk not installed — tracing disabled')
        return

    # If a provider is already set (e.g. by observability/tracing.py), skip.
    existing = trace.get_tracer_provider()
    # The default no-op provider type name is 'ProxyTracerProvider' or
    # 'NoOpTracerProvider'; a real SDK provider is 'TracerProvider'.
    if type(existing).__name__ == 'TracerProvider':
        logger.debug('OTel TracerProvider already configured — skipping configure_otel()')
        return

    service_name = os.environ.get('OTEL_SERVICE_NAME', 'nexus-api')
    resource = Resource.create({SERVICE_NAME: service_name})
    provider = TracerProvider(resource=resource)

    otlp_endpoint = os.environ.get('OTEL_EXPORTER_OTLP_ENDPOINT', '')
    if otlp_endpoint:
        try:
            from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter
            exporter = OTLPSpanExporter(endpoint=otlp_endpoint, insecure=True)
            provider.add_span_processor(BatchSpanProcessor(exporter))
            logger.info('OTel OTLP exporter → %s', otlp_endpoint)
        except ImportError:
            logger.debug('opentelemetry-exporter-otlp-proto-grpc not installed')

    trace.set_tracer_provider(provider)

    # Auto-instrument Django
    try:
        from opentelemetry.instrumentation.django import DjangoInstrumentor
        DjangoInstrumentor().instrument()
    except ImportError:
        pass

    # Auto-instrument Celery
    try:
        from opentelemetry.instrumentation.celery import CeleryInstrumentor
        CeleryInstrumentor().instrument()
    except ImportError:
        pass

    # Auto-instrument psycopg2
    try:
        from opentelemetry.instrumentation.psycopg2 import Psycopg2Instrumentor
        Psycopg2Instrumentor().instrument()
    except ImportError:
        pass

    logger.info('OpenTelemetry configured for service: %s', service_name)
