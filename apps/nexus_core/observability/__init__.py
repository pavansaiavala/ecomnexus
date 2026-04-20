"""
Observability — Prometheus metrics + OpenTelemetry traces + structured logging.

Keeps dependencies optional: if prometheus_client / opentelemetry is not
installed, the module loads and operates in no-op mode.
"""

__all__ = []
