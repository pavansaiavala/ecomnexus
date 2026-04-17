"""
nexus_products signals.

Thin receivers — all business logic in tasks.py.
Uses post_save (not pre_save) so the record is guaranteed committed before tasks run.
"""
import logging

from django.db.models.signals import post_save
from django.dispatch import receiver

from apps.nexus_products.models import Product, ProductVariant

logger = logging.getLogger(__name__)


@receiver(post_save, sender=Product)
def on_product_saved(sender, instance, created, update_fields=None, **kwargs):
    """Dispatch on_product_created or on_product_updated to Celery."""
    try:
        from apps.nexus_products.tasks import on_product_created, on_product_updated

        if created:
            on_product_created.delay(str(instance.id), str(instance.tenant_id))
        else:
            changed = list(update_fields) if update_fields else []
            on_product_updated.delay(str(instance.id), str(instance.tenant_id), changed)
    except ImportError:
        pass
    except Exception:
        logger.exception('Product signal dispatch failed for %s', instance.id)


@receiver(post_save, sender=ProductVariant)
def on_variant_saved(sender, instance, created, **kwargs):
    """
    When a variant is saved, re-push channel inventory for that specific variant.
    Variants can have their own price and weight — price changes affect margin calculations.
    """
    try:
        from apps.nexus_inventory.tasks import push_channel_inventory
        push_channel_inventory.delay(
            tenant_id=str(instance.tenant_id),
            product_id=str(instance.product_id),
            variant_id=str(instance.id),
        )
    except Exception:
        pass
