from django.apps import AppConfig


class NexusCoreConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.nexus_core'
    label = 'nexus_core'
    verbose_name = 'Nexus Core'

    def ready(self):
        """Wire up signals on app ready."""
        import apps.nexus_core.signals  # noqa: F401
