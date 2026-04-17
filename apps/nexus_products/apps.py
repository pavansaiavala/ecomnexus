from django.apps import AppConfig


class NexusProductsConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.nexus_products'
    label = 'nexus_products'
    verbose_name = 'Nexus Products'

    def ready(self):
        import apps.nexus_products.signals  # noqa: F401 — registers signal receivers
