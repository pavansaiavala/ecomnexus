"""
Celery background tasks for channel integration.

All tasks follow the pattern:
  @shared_task(bind=True, max_retries=3)
  def task_name(self, ...):
      set_current_tenant(tenant_id)
      try:
          ...
      except Exception as exc:
          logger.exception(...)
          raise self.retry(exc=exc, countdown=60)
"""
from __future__ import annotations

import logging
from datetime import timedelta

from celery import shared_task, group
from django.utils import timezone

logger = logging.getLogger(__name__)


def _set_tenant(tenant_id: str):
    """Set tenant context for multi-tenant safety."""
    try:
        from apps.nexus_core.middleware import set_current_tenant
        set_current_tenant(tenant_id)
    except Exception:
        pass


def _get_tenant(tenant_id: str):
    from apps.nexus_core.models import Tenant
    return Tenant.objects.get(id=tenant_id)


# ------------------------------------------------------------------
# Product Sync Tasks
# ------------------------------------------------------------------

@shared_task(bind=True, max_retries=3)
def sync_product_to_channel(self, product_id: str, channel_code: str, tenant_id: str):
    """Sync a single product to a specific channel."""
    _set_tenant(tenant_id)
    try:
        from apps.nexus_channels.services.product_sync import ProductSyncService
        from apps.nexus_products.models import Product

        tenant = _get_tenant(tenant_id)
        product = Product.objects.get(id=product_id, tenant=tenant)

        # Build unified schema from Django model
        from apps.nexus_channels.schemas import UnifiedProduct
        unified = _product_to_schema(product)

        service = ProductSyncService(tenant)
        results = service.sync_product(unified, channel_codes=[channel_code])
        return {'product_id': product_id, 'results': {k: v.success for k, v in results.items()}}
    except Exception as exc:
        logger.exception("sync_product_to_channel failed: %s", exc)
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=2)
def sync_products_bulk(self, sync_job_id: str):
    """Process a bulk product sync job."""
    try:
        from apps.nexus_channels.models import SyncJob
        job = SyncJob.objects.get(id=sync_job_id)
        _set_tenant(str(job.tenant_id))

        from apps.nexus_channels.services.product_sync import ProductSyncService
        from apps.nexus_products.models import Product

        service = ProductSyncService(job.tenant)
        skus = job.entity_ids or []

        for sku in skus:
            try:
                product = Product.objects.get(tenant=job.tenant, sku=sku)
                unified = _product_to_schema(product)
                service.sync_product(unified, channel_codes=[job.channel_code] if job.channel_code else None)
            except Product.DoesNotExist:
                logger.warning("Product not found for SKU %s", sku)
            except Exception as exc:
                logger.exception("Failed to sync SKU %s: %s", sku, exc)

        from apps.nexus_channels.services.product_sync import ProductSyncService as PSS
        PSS._finalize_sync_job(PSS, sync_job_id)
        return {'sync_job_id': sync_job_id, 'status': 'completed'}
    except Exception as exc:
        logger.exception("sync_products_bulk failed: %s", exc)
        raise self.retry(exc=exc, countdown=120)


# ------------------------------------------------------------------
# Inventory Sync Tasks
# ------------------------------------------------------------------

@shared_task(bind=True, max_retries=3)
def sync_inventory_to_channel(self, sku: str, channel_code: str, tenant_id: str, warehouse_id: str = 'default'):
    """Push inventory update for a single SKU to a channel."""
    _set_tenant(tenant_id)
    try:
        from apps.nexus_channels.services.inventory_sync import InventorySyncService
        tenant = _get_tenant(tenant_id)
        service = InventorySyncService(tenant)
        results = service.push_inventory(sku, warehouse_id, channel_codes=[channel_code])
        return {'sku': sku, 'results': {k: v.success for k, v in results.items()}}
    except Exception as exc:
        logger.exception("sync_inventory_to_channel failed: %s", exc)
        raise self.retry(exc=exc, countdown=30)


@shared_task(bind=True, max_retries=2)
def sync_inventory_bulk(self, sync_job_id: str):
    """Process a bulk inventory sync job."""
    try:
        from apps.nexus_channels.models import SyncJob
        job = SyncJob.objects.get(id=sync_job_id)
        _set_tenant(str(job.tenant_id))

        from apps.nexus_channels.services.inventory_sync import InventorySyncService
        service = InventorySyncService(job.tenant)
        skus = job.entity_ids or []

        for sku in skus:
            try:
                service.push_inventory(sku, channel_codes=[job.channel_code] if job.channel_code else None)
            except Exception as exc:
                logger.exception("Failed to sync inventory for SKU %s: %s", sku, exc)

        service._finalize_job(sync_job_id)
        return {'sync_job_id': sync_job_id, 'status': 'completed'}
    except Exception as exc:
        logger.exception("sync_inventory_bulk failed: %s", exc)
        raise self.retry(exc=exc, countdown=120)


# ------------------------------------------------------------------
# Order / Webhook Tasks
# ------------------------------------------------------------------

@shared_task(bind=True, max_retries=5)
def process_channel_webhook(self, webhook_log_id: str):
    """Process an inbound channel webhook asynchronously."""
    try:
        from apps.nexus_channels.models import ChannelWebhookLog
        log = ChannelWebhookLog.objects.select_related('connection').get(id=webhook_log_id)
        _set_tenant(str(log.connection.tenant_id))

        from apps.nexus_channels.services.order_sync import OrderSyncService
        service = OrderSyncService(log.connection.tenant)
        result = service.process_webhook(webhook_log_id)
        return result
    except Exception as exc:
        logger.exception("process_channel_webhook failed: %s", exc)
        raise self.retry(exc=exc, countdown=30)


@shared_task(bind=True, max_retries=3)
def backfill_orders(self, channel_code: str, since_iso: str, until_iso: str, tenant_id: str):
    """Backfill orders from a channel for a date range."""
    _set_tenant(tenant_id)
    try:
        from apps.nexus_channels.adapters.registry import get_adapter
        from apps.nexus_channels.models import ChannelConnection

        tenant = _get_tenant(tenant_id)
        conn = ChannelConnection.objects.get(tenant=tenant, channel_code=channel_code, status='ACTIVE')
        adapter_class = get_adapter(channel_code)
        adapter = adapter_class(conn)

        since = timezone.datetime.fromisoformat(since_iso)
        until = timezone.datetime.fromisoformat(until_iso)

        count = 0
        for channel_order in adapter.backfill_orders(since, until):
            # Create webhook log and process
            from apps.nexus_channels.services.sync_logger import SyncLogger
            sync_logger = SyncLogger(conn)
            log = sync_logger.log_webhook(
                event_type='orders/backfill',
                channel_event_id=channel_order.channel_order_id,
                payload=channel_order.raw_payload,
                signature_valid=True,
            )
            from apps.nexus_channels.services.order_sync import OrderSyncService
            service = OrderSyncService(tenant)
            service.process_webhook(str(log.id))
            count += 1

        return {'channel': channel_code, 'backfilled': count}
    except Exception as exc:
        logger.exception("backfill_orders failed: %s", exc)
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=2)
def backfill_orders_job(self, sync_job_id: str):
    """Backfill orders as a SyncJob."""
    from apps.nexus_channels.models import SyncJob
    job = SyncJob.objects.get(id=sync_job_id)
    since = job.config.get('since')
    until = job.config.get('until')
    if since and until:
        backfill_orders.delay(job.channel_code, since, until, str(job.tenant_id))
    return {'sync_job_id': sync_job_id}


# ------------------------------------------------------------------
# Fulfillment Tasks
# ------------------------------------------------------------------

@shared_task(bind=True, max_retries=3)
def push_fulfillment_to_channel(self, order_id: str, channel_code: str, tenant_id: str):
    """Push fulfillment update for an order to its channel."""
    _set_tenant(tenant_id)
    try:
        from apps.nexus_channels.services.fulfillment_sync import FulfillmentSyncService
        tenant = _get_tenant(tenant_id)
        service = FulfillmentSyncService(tenant)
        result = service.push_fulfillment(order_id, channel_code=channel_code)
        return result
    except Exception as exc:
        logger.exception("push_fulfillment_to_channel failed: %s", exc)
        raise self.retry(exc=exc, countdown=60)


# ------------------------------------------------------------------
# Health & Maintenance
# ------------------------------------------------------------------

@shared_task(bind=True, max_retries=2)
def health_check_all_channels(self, tenant_id: str):
    """Run health checks on all active connections for a tenant."""
    _set_tenant(tenant_id)
    try:
        from apps.nexus_channels.adapters.registry import get_adapter
        from apps.nexus_channels.models import ChannelConnection

        tenant = _get_tenant(tenant_id)
        connections = ChannelConnection.objects.filter(tenant=tenant, status='ACTIVE')
        results = []
        for conn in connections:
            adapter_class = get_adapter(conn.channel_code)
            if not adapter_class:
                continue
            adapter = adapter_class(conn)
            result = adapter.health_check()
            conn.health_status = {
                'healthy': result.healthy,
                'latency_ms': result.latency_ms,
                'error': result.error,
                'checked_at': result.checked_at.isoformat() if result.checked_at else None,
            }
            conn.save(update_fields=['health_status', 'updated_at'])
            results.append({
                'channel': conn.channel_code,
                'healthy': result.healthy,
                'latency_ms': result.latency_ms,
            })
        return {'tenant_id': tenant_id, 'checks': results}
    except Exception as exc:
        logger.exception("health_check_all_channels failed: %s", exc)
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=1)
def cleanup_old_webhook_logs(self, days: int = 30):
    """Delete webhook logs older than N days."""
    try:
        from apps.nexus_channels.models import ChannelWebhookLog, ChannelPushLog
        cutoff = timezone.now() - timedelta(days=days)
        wh_deleted, _ = ChannelWebhookLog.objects.filter(received_at__lt=cutoff).delete()
        push_deleted, _ = ChannelPushLog.objects.filter(pushed_at__lt=cutoff).delete()
        return {'webhook_logs_deleted': wh_deleted, 'push_logs_deleted': push_deleted}
    except Exception as exc:
        logger.exception("cleanup_old_webhook_logs failed: %s", exc)
        raise self.retry(exc=exc, countdown=3600)


# ------------------------------------------------------------------
# WhatsApp Notification Tasks
# ------------------------------------------------------------------

@shared_task(bind=True, max_retries=3)
def send_whatsapp_order_confirmation(self, order_id: str, tenant_id: str):
    """Send WhatsApp order confirmation to customer."""
    _set_tenant(tenant_id)
    try:
        from apps.nexus_channels.adapters.whatsapp import WhatsAppAdapter
        from apps.nexus_channels.models import ChannelConnection
        from apps.nexus_orders.models import Order

        tenant = _get_tenant(tenant_id)
        order = Order.objects.get(id=order_id, tenant=tenant)

        conn = ChannelConnection.objects.filter(
            tenant=tenant, channel_code='WHATSAPP', status='ACTIVE'
        ).first()
        if not conn:
            return {'status': 'skipped', 'reason': 'no_whatsapp_connection'}

        adapter = WhatsAppAdapter(conn)
        # Build simple notification
        phone = order.customer.phone if order.customer else None
        if not phone:
            return {'status': 'skipped', 'reason': 'no_phone'}

        items_text = '\n'.join(
            f"• {li.product_name} x{li.quantity}"
            for li in order.line_items.all()
        )
        text = (
            f"✅ Order Confirmed!\n\n"
            f"Order #{order.order_number or order.id[:8]}\n"
            f"Items:\n{items_text}\n\n"
            f"Total: ₹{order.grand_total_paise / 100:.2f}\n"
            f"We'll notify you when it ships."
        )
        result = adapter.send_text_message(phone, text)
        return {'status': 'success' if result.success else 'failed', 'error': result.error}
    except Exception as exc:
        logger.exception("send_whatsapp_order_confirmation failed: %s", exc)
        raise self.retry(exc=exc, countdown=60)


# ------------------------------------------------------------------
# Utilities
# ------------------------------------------------------------------

def _product_to_schema(product):
    """Convert Django Product model to UnifiedProduct schema."""
    from apps.nexus_channels.schemas import (
        Compliance,
        Pricing,
        SEO,
        UnifiedProduct,
        UnifiedVariant,
    )

    variants = []
    for v in product.variants.filter(is_deleted=False):
        variants.append(UnifiedVariant(
            sku=v.sku,
            attributes=v.attributes_json or {},
            price_paise=v.price or 0,
            compare_price_paise=v.compare_price or None,
            cost_price_paise=v.cost_price or None,
            weight_grams=v.weight_override,
            images=[img.url for img in v.images.filter(is_deleted=False)],
        ))

    images = [img.url for img in product.images.filter(is_deleted=False)]

    return UnifiedProduct(
        id=str(product.id),
        sku=product.sku,
        name=product.name,
        description=product.description or '',
        brand=product.brand or '',
        category={'id': str(product.category_id)} if product.category else {},
        variants=variants,
        images=images,
        attributes={},
        seo=SEO(
            title=product.category.meta_title if product.category else '',
            description=product.category.meta_description if product.category else '',
        ),
        pricing=Pricing(
            mrp_paise=variants[0].price_paise if variants else 0,
            cost_price_paise=variants[0].cost_price_paise if variants and variants[0].cost_price_paise else 0,
        ),
        compliance=Compliance(
            hsn_code=product.hsn_code or '',
            gst_rate=None,
        ),
        status='active' if product.status == 'ACTIVE' else 'inactive',
        created_at=product.created_at,
        updated_at=product.updated_at,
    )
