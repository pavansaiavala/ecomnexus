"""
Celery tasks for Dukaan integration.
"""
import logging

from celery import shared_task

from apps.nexus_core.models import Tenant

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3, default_retry_delay=60)
def register_dukaan_webhooks(self, tenant_id: str):
    """
    Register webhooks in Dukaan for a tenant.

    Args:
        tenant_id: The tenant ID as string
    """
    try:
        tenant = Tenant.objects.get(id=tenant_id)
    except Tenant.DoesNotExist:
        logger.error('Tenant %s not found for webhook registration', tenant_id)
        return

    # Dukaan webhook registration
    # Note: Dukaan API may require specific webhook endpoints
    # This is a placeholder implementation
    logger.info('Registering Dukaan webhooks for tenant %s', tenant_id)

    # TODO: Implement actual webhook registration based on Dukaan API capabilities
    # This might involve:
    # 1. Listing existing webhooks
    # 2. Creating new webhook subscriptions for order events
    # 3. Storing webhook IDs in DukaanConnection

    return {'status': 'completed', 'tenant_id': tenant_id}


@shared_task(bind=True, max_retries=3, default_retry_delay=60)
def backfill_dukaan_orders(self, tenant_id: str, days: int = 30):
    """
    Backfill orders from Dukaan for a tenant.

    Args:
        tenant_id: The tenant ID as string
        days: Number of days to backfill
    """
    try:
        tenant = Tenant.objects.get(id=tenant_id)
    except Tenant.DoesNotExist:
        logger.error('Tenant %s not found for order backfill', tenant_id)
        return

    from .services.dukaan_sync import backfill_orders

    logger.info('Starting Dukaan order backfill for tenant %s (%s days)', tenant_id, days)
    result = backfill_orders(tenant, days=days)
    logger.info(
        'Dukaan backfill complete for tenant %s: synced=%s, failed=%s',
        tenant_id, result.get('synced', 0), result.get('failed', 0)
    )

    return {
        'status': 'completed',
        'tenant_id': tenant_id,
        'synced': result.get('synced', 0),
        'failed': result.get('failed', 0),
    }


@shared_task(bind=True, max_retries=3, default_retry_delay=300)
def sync_dukaan_inventory(self, tenant_id: str, product_ids: list = None):
    """
    Sync inventory from Nexus to Dukaan.

    Args:
        tenant_id: The tenant ID as string
        product_ids: Optional list of product IDs to sync (None = all)
    """
    try:
        tenant = Tenant.objects.get(id=tenant_id)
    except Tenant.DoesNotExist:
        logger.error('Tenant %s not found for inventory sync', tenant_id)
        return

    from apps.nexus_marketplace.models import ChannelSkuMapping
    from .services.dukaan_sync import push_inventory

    logger.info('Starting Dukaan inventory sync for tenant %s', tenant_id)

    mappings = ChannelSkuMapping.objects.filter(
        tenant=tenant,
        platform='DUKAAN',
        is_active=True,
        sync_enabled=True,
    )

    if product_ids:
        mappings = mappings.filter(product_id__in=product_ids)

    success_count = 0
    failed_count = 0

    for mapping in mappings:
        try:
            result = push_inventory(
                tenant=tenant,
                product_id=mapping.product_id,
                variant_id=mapping.variant_id,
                qty=mapping.product.inventory_quantity if mapping.variant is None else mapping.variant.inventory_quantity,
            )
            if result:
                success_count += 1
            else:
                failed_count += 1
        except Exception as exc:
            logger.error('Inventory sync failed for %s: %s', mapping.product_id, exc)
            failed_count += 1

    logger.info(
        'Dukaan inventory sync complete for tenant %s: success=%s, failed=%s',
        tenant_id, success_count, failed_count
    )

    return {
        'status': 'completed',
        'tenant_id': tenant_id,
        'success_count': success_count,
        'failed_count': failed_count,
    }


@shared_task(bind=True, max_retries=5, default_retry_delay=60)
def process_dukaan_webhook(self, tenant_id: str, webhook_log_id: int):
    """
    Process a Dukaan webhook asynchronously.

    Args:
        tenant_id: The tenant ID as string
        webhook_log_id: The DukaanWebhookLog ID
    """
    try:
        tenant = Tenant.objects.get(id=tenant_id)
    except Tenant.DoesNotExist:
        logger.error('Tenant %s not found for webhook processing', tenant_id)
        return

    from .models import DukaanWebhookLog
    from .ingest.dukaan import DukaanIngest

    try:
        log = DukaanWebhookLog.objects.get(id=webhook_log_id, tenant=tenant)
    except DukaanWebhookLog.DoesNotExist:
        logger.error('Webhook log %s not found', webhook_log_id)
        return

    # Process based on event type
    event_type = log.event_type
    payload = log.payload

    try:
        if event_type in ['order.created', 'order.placed']:
            result = DukaanIngest.ingest_order(
                tenant=tenant,
                dukaan_payload=payload,
            )
        elif event_type in ['order.updated', 'order.status_changed']:
            result = DukaanIngest.ingest_order_update(
                tenant=tenant,
                dukaan_payload=payload,
            )
        else:
            logger.info('Unhandled Dukaan event type: %s', event_type)
            return

        if result.get('success'):
            log.status = 'processed'
        else:
            log.status = 'failed'
            log.error_message = result.get('error', 'Unknown error')

    except Exception as exc:
        logger.exception('Webhook processing failed: %s', exc)
        log.status = 'failed'
        log.error_message = str(exc)
        # Retry the task
        raise self.retry(exc=exc)

    log.save()
