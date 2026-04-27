from django.apps import AppConfig


class NexusOrdersConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.nexus_orders'
    label = 'nexus_orders'
    verbose_name = 'Nexus Orders'

    def ready(self):
        import apps.nexus_orders.signals  # noqa: F401
