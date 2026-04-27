from django.apps import AppConfig


class NexusCoreConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.nexus_core'
    label = 'nexus_core'
    verbose_name = 'Nexus Core'

    def ready(self):
        """Wire up signals on app ready."""
        import apps.nexus_core.signals  # noqa: F401

        # OpenTelemetry bootstrap (no-op unless NEXUS_OTEL_ENABLED=True)
        try:
            from apps.nexus_core.observability.tracing import init_tracing
            init_tracing()
        except Exception:
            # Never block app start on tracing errors
            pass

        # Always-on OTel bootstrap via telemetry.py (no-ops if SDK absent or
        # if a provider was already configured by init_tracing above).
        try:
            from apps.nexus_core.telemetry import configure_otel
            configure_otel()
        except Exception:
            pass
