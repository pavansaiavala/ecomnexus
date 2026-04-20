from django.apps import AppConfig


class NexusBridgesConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.nexus_bridges'
    label = 'nexus_bridges'
    verbose_name = 'Nexus Storefront Bridges'

    def ready(self):
        # Wire up signal handlers for outbound webhooks (Order/Return/Ticket)
        try:
            from . import signals  # noqa: F401
        except Exception:
            # Signals are best-effort; do not break app bootstrap on import errors
            pass
