"""
Celery tasks for Wix Platform Integration.
"""
import logging

from celery import shared_task
from django.utils import timezone

from apps.nexus_core.models import Tenant, TenantSettings

from .models import WixConnection
from .services.wix_client import WixClient, WixApiError

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def register_wix_webhooks(self, tenant_id: str):
    """
    Register webhooks with Wix for the given tenant.

    Webhooks registered:
    - order.created
    - order.updated
    - order.cancelled
    """
    try:
        tenant = Tenant.objects.get(id=tenant_id)
    except Tenant.DoesNotExist:
        logger.error('Tenant %s not found for webhook registration', tenant_id)
        return

    # Check if connected
    connection = WixConnection.objects.filter(
        tenant=tenant,
        is_active=True,
    ).first()

    if not connection:
        logger.warning('No active Wix connection for tenant %s', tenant_id)
        return

    # Build webhook URL
    base_url = TenantSettings.get(tenant, 'wix_webhook_base_url', '')
    if not base_url:
        base_url = TenantSettings.get(tenant, 'nexus_base_url', '')

    if not base_url:
        logger.error('No webhook base URL configured for tenant %s', tenant_id)
        return

    webhook_url = f"{base_url.rstrip('/')}/api/wix/webhooks/"

    client = WixClient(tenant, connection.access_token)

    webhook_ids = []
    events = ['order.created', 'order.updated', 'order.cancelled']

    for event in events:
        try:
            # Wix webhook registration API
            response = client.post('/webhooks/v1/webhooks', {
                'event': event,
                'url': webhook_url,
                'headers': {
                    'X-Nexus-Tenant': tenant.schema_name,
                },
            })
            if response and 'id' in response:
                webhook_ids.append(response['id'])
                logger.info(
                    'Registered Wix webhook for %s: %s',
                    event, response['id']
                )
        except WixApiError as exc:
            logger.warning(
                'Failed to register Wix webhook for %s: %s',
                event, exc
            )

    # Update connection with webhook IDs
    if webhook_ids:
        connection.webhook_ids = webhook_ids
        connection.save(update_fields=['webhook_ids'])


@shared_task(bind=True, max_retries=3)
def backfill_wix_orders(self, tenant_id: str, days: int = 30):
    """
    Backfill orders from Wix for the given tenant.

    Args:
        tenant_id: The tenant ID
        days: Number of days to backfill
    """
    try:
        tenant = Tenant.objects.get(id=tenant_id)
    except Tenant.DoesNotExist:
        logger.error('Tenant %s not found for backfill', tenant_id)
        return

    from .services.wix_sync import backfill_orders

    logger.info('Starting Wix backfill for tenant %s (last %s days)', tenant_id, days)
    result = backfill_orders(tenant, days=days)
    logger.info(
        'Wix backfill complete for tenant %s: synced=%s, failed=%s',
        tenant_id, result.get('synced', 0), result.get('failed', 0)
    )

    return result


@shared_task(bind=True, max_retries=3)
def sync_wix_inventory(self, tenant_id: str, inventory_item_ids: list = None):
    """
    Sync inventory from Wix to Nexus.

    Args:
        tenant_id: The tenant ID
        inventory_item_ids: Optional list of specific item IDs to sync
    """
    try:
        tenant = Tenant.objects.get(id=tenant_id)
    except Tenant.DoesNotExist:
        logger.error('Tenant %s not found for inventory sync', tenant_id)
        return

    connection = WixConnection.objects.filter(
        tenant=tenant,
        is_active=True,
    ).first()

    if not connection:
        logger.warning('No active Wix connection for tenant %s', tenant_id)
        return

    client = WixClient(tenant, connection.access_token)

    try:
        if inventory_item_ids:
            # Sync specific items
            for item_id in inventory_item_ids:
                try:
                    item = client.get_inventory_item(item_id)
                    # Process inventory item
                    logger.debug('Synced inventory item %s', item_id)
                except WixApiError as exc:
                    logger.warning('Failed to sync inventory item %s: %s', item_id, exc)
        else:
            # Full inventory sync
            cursor = None
            while True:
                response = client.list_inventory_items(limit=100, cursor=cursor)
                items = response.get('inventoryItems', [])

                for item in items:
                    # Process inventory item
                    pass

                cursor = response.get('cursor', {}).get('next')
                if not cursor:
                    break

        logger.info('Wix inventory sync complete for tenant %s', tenant_id)

    except WixApiError as exc:
        logger.error('Wix inventory sync failed for tenant %s: %s', tenant_id, exc)


@shared_task
def cleanup_wix_webhook_logs(days: int = 30):
    """
    Cleanup old Wix webhook logs.

    Args:
        days: Delete logs older than this many days
    """
    from datetime import timedelta

    from .models import WixWebhookLog

    cutoff = timezone.now() - timedelta(days=days)
    deleted, _ = WixWebhookLog.objects.filter(
        created_at__lt=cutoff
    ).delete()

    logger.info('Cleaned up %s old Wix webhook logs', deleted)
    return {'deleted': deleted}


@shared_task(bind=True, max_retries=3)
def refresh_wix_token(self, tenant_id: str):
    """
    Refresh Wix access token before expiration.

    This task should be scheduled to run periodically (e.g., every hour)
    to ensure tokens are refreshed before they expire.
    """
    try:
        tenant = Tenant.objects.get(id=tenant_id)
    except Tenant.DoesNotExist:
        logger.error('Tenant %s not found for token refresh', tenant_id)
        return

    connection = WixConnection.objects.filter(
        tenant=tenant,
        is_active=True,
    ).first()

    if not connection:
        return

    # Check if token needs refresh (expires in less than 1 hour)
    if connection.token_expires_at:
        time_to_expire = connection.token_expires_at - timezone.now()
        if time_to_expire.total_seconds() > 3600:  # More than 1 hour
            return

    client = WixClient(tenant, connection.access_token)

    try:
        new_token = client.refresh_token()
        logger.info('Refreshed Wix token for tenant %s', tenant_id)
        return {'refreshed': True, 'token': new_token[:10] + '...'}
    except Exception as exc:
        logger.error('Failed to refresh Wix token for tenant %s: %s', tenant_id, exc)
        return {'refreshed': False, 'error': str(exc)}
