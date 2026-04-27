"""
Wix inventory sync using Wix REST API.
Pushes quantity to Wix inventory items via:
  PATCH /stores/v1/inventoryItems/{id}
Credentials: TenantSettings 'wix_access_token', 'wix_site_id'
"""
import logging
from typing import Optional

from apps.nexus_core.models import TenantSettings
from apps.nexus_marketplace.models import ChannelSkuMapping

logger = logging.getLogger(__name__)


def get_wix_client(tenant):
    """Get configured Wix client for tenant."""
    from .wix_client import WixClient, WixAuthError

    token = TenantSettings.get(tenant, 'wix_access_token', '')
    if not token:
        logger.debug('Wix access token not configured for tenant %s', tenant.id)
        return None

    return WixClient(tenant, access_token=token)


def push_inventory(
    tenant,
    product_id: str,
    variant_id: Optional[str],
    qty: int,
) -> bool:
    """
    Push inventory quantity for a product/variant to Wix.

    Args:
        tenant: The tenant object
        product_id: Nexus product ID
        variant_id: Nexus variant ID (optional)
        qty: Quantity to set (must be >= 0)

    Returns:
        True if successful, False otherwise
    """
    from django.utils import timezone

    # Get active mapping
    mapping = ChannelSkuMapping.objects.filter(
        tenant=tenant,
        product_id=product_id,
        variant_id=variant_id,
        platform='WIX',
        is_active=True,
        sync_enabled=True,
    ).first()

    if not mapping:
        logger.debug(
            'No active WIX mapping for product %s variant %s',
            product_id, variant_id
        )
        return False

    # Get Wix client
    client = get_wix_client(tenant)
    if not client:
        return False

    try:
        # Update inventory in Wix
        client.update_inventory(
            inventory_item_id=mapping.platform_listing_id,
            quantity=max(0, qty),
            track_quantity=True,
        )

        # Update last synced timestamp
        ChannelSkuMapping.objects.filter(pk=mapping.pk).update(
            last_synced_at=timezone.now()
        )

        logger.info(
            'Wix inventory updated for %s: qty=%s',
            mapping.platform_listing_id, qty
        )
        return True

    except Exception as exc:
        logger.error(
            'Wix inventory push failed for %s: %s',
            product_id, exc
        )
        return False


def push_inventory_bulk(
    tenant,
    updates: list[dict],
) -> dict:
    """
    Push inventory updates in bulk to Wix.

    Args:
        tenant: The tenant object
        updates: List of dicts with {product_id, variant_id, qty}

    Returns:
        Dict with {success_count, failed_count, errors}
    """
    from .wix_client import WixApiError

    results = {
        'success_count': 0,
        'failed_count': 0,
        'errors': [],
    }

    client = get_wix_client(tenant)
    if not client:
        results['errors'].append('Wix not configured')
        return results

    # Build bulk update payload
    bulk_items = []
    for update in updates:
        mapping = ChannelSkuMapping.objects.filter(
            tenant=tenant,
            product_id=update['product_id'],
            variant_id=update.get('variant_id'),
            platform='WIX',
            is_active=True,
            sync_enabled=True,
        ).first()

        if not mapping:
            results['failed_count'] += 1
            results['errors'].append(
                f"No mapping for {update['product_id']}"
            )
            continue

        bulk_items.append({
            'inventoryItemId': mapping.platform_listing_id,
            'quantity': max(0, update['qty']),
            'trackQuantity': True,
        })

    if not bulk_items:
        return results

    try:
        client.bulk_update_inventory(bulk_items)
        results['success_count'] = len(bulk_items)

        # Update timestamps
        from django.utils import timezone
        ChannelSkuMapping.objects.filter(
            tenant=tenant,
            platform_listing_id__in=[i['inventoryItemId'] for i in bulk_items]
        ).update(last_synced_at=timezone.now())

    except WixApiError as exc:
        results['failed_count'] = len(bulk_items)
        results['errors'].append(str(exc))
        logger.error('Wix bulk inventory update failed: %s', exc)

    return results


def pull_orders(
    tenant,
    limit: int = 100,
    cursor: Optional[str] = None,
    since: Optional[str] = None,
) -> dict:
    """
    Pull orders from Wix.

    Args:
        tenant: The tenant object
        limit: Maximum orders to fetch
        cursor: Pagination cursor from previous call
        since: ISO datetime to fetch orders since

    Returns:
        Dict with {orders: [...], cursor: str or None}
    """
    from .wix_client import WixApiError

    client = get_wix_client(tenant)
    if not client:
        return {'orders': [], 'cursor': None, 'error': 'Wix not configured'}

    try:
        filters = {}
        if since:
            filters['createdDate'] = {'$gte': since}

        response = client.query_orders(
            filters=filters if filters else None,
            limit=limit,
            cursor=cursor,
        )

        orders = response.get('orders', [])
        next_cursor = response.get('cursor', {}).get('next')

        return {
            'orders': orders,
            'cursor': next_cursor,
        }

    except WixApiError as exc:
        logger.error('Wix orders pull failed: %s', exc)
        return {
            'orders': [],
            'cursor': None,
            'error': str(exc),
        }


def sync_order(tenant, wix_order_id: str) -> dict:
    """
    Sync a specific order from Wix.

    Args:
        tenant: The tenant object
        wix_order_id: The Wix order ID

    Returns:
        Dict with {success: bool, order_id: str, error: str}
    """
    from .wix_client import WixApiError, normalize_wix_order
    from apps.nexus_wix.ingest.wix import WixIngest

    client = get_wix_client(tenant)
    if not client:
        return {'success': False, 'error': 'Wix not configured'}

    try:
        # Fetch order from Wix
        wix_order = client.get_order(wix_order_id)

        # Normalize and ingest
        return WixIngest.ingest_order(
            tenant=tenant,
            wix_payload=wix_order,
        )

    except WixApiError as exc:
        logger.error('Wix order sync failed: %s', exc)
        return {'success': False, 'error': str(exc)}


def ping(tenant) -> tuple[bool, int, str]:
    """
    Ping Wix API to check connectivity.

    Returns:
        Tuple of (reachable: bool, response_ms: int, error: str)
    """
    import time

    from .wix_client import WixApiError

    token = TenantSettings.get(tenant, 'wix_access_token', '')
    if not token:
        return False, 0, 'Not configured'

    client = get_wix_client(tenant)
    if not client:
        return False, 0, 'Not configured'

    start = time.time()
    try:
        # Query for a single order to test connectivity
        client.list_orders(limit=1)
        ms = int((time.time() - start) * 1000)
        return True, ms, ''
    except WixApiError as exc:
        ms = int((time.time() - start) * 1000)
        return False, ms, str(exc)[:200]
    except Exception as exc:
        ms = int((time.time() - start) * 1000)
        return False, ms, str(exc)[:200]


def backfill_orders(
    tenant,
    days: int = 30,
    per_page: int = 100,
) -> dict:
    """
    Backfill orders from Wix for the specified number of days.

    Args:
        tenant: The tenant object
        days: Number of days to backfill
        per_page: Orders per page

    Returns:
        Dict with {synced: int, failed: int, errors: [...]}
    """
    from datetime import datetime, timedelta

    from .wix_client import WixApiError
    from apps.nexus_wix.ingest.wix import WixIngest

    since = (datetime.now() - timedelta(days=days)).isoformat()

    client = get_wix_client(tenant)
    if not client:
        return {'synced': 0, 'failed': 0, 'errors': ['Wix not configured']}

    results = {
        'synced': 0,
        'failed': 0,
        'errors': [],
    }

    cursor = None

    while True:
        try:
            response = pull_orders(tenant, limit=per_page, cursor=cursor, since=since)

            if 'error' in response:
                results['errors'].append(response['error'])
                break

            orders = response.get('orders', [])

            for wix_order in orders:
                try:
                    result = WixIngest.ingest_order(
                        tenant=tenant,
                        wix_payload=wix_order,
                    )
                    if result['success']:
                        results['synced'] += 1
                    else:
                        results['failed'] += 1
                        results['errors'].append(result.get('error', 'Unknown error'))
                except Exception as exc:
                    results['failed'] += 1
                    results['errors'].append(str(exc))

            cursor = response.get('cursor')
            if not cursor:
                break

        except WixApiError as exc:
            results['errors'].append(str(exc))
            break

    logger.info(
        'Wix backfill complete for tenant %s: synced=%s, failed=%s',
        tenant.id, results['synced'], results['failed']
    )

    return results
