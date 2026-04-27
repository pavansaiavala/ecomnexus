"""
Hostinger inventory sync using Hostinger REST API.
Pushes quantity to Hostinger inventory via:
  POST /sites/{site_id}/inventory/update
Credentials: TenantSettings 'hostinger_api_key', 'hostinger_site_id'
"""
import logging
from typing import Optional

from apps.nexus_core.models import TenantSettings
from apps.nexus_marketplace.models import ChannelSkuMapping

logger = logging.getLogger(__name__)


def get_hostinger_client(tenant):
    """Get configured Hostinger client for tenant."""
    from .hostinger_client import HostingerClient, HostingerAuthError

    api_key = TenantSettings.get(tenant, 'hostinger_api_key', '')
    if not api_key:
        logger.debug('Hostinger API key not configured for tenant %s', tenant.id)
        return None

    return HostingerClient(tenant, api_key=api_key)


def push_inventory(
    tenant,
    product_id: str,
    variant_id: Optional[str],
    qty: int,
) -> bool:
    """
    Push inventory quantity for a product/variant to Hostinger.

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
        platform='HOSTINGER',
        is_active=True,
        sync_enabled=True,
    ).first()

    if not mapping:
        logger.debug(
            'No active HOSTINGER mapping for product %s variant %s',
            product_id, variant_id
        )
        return False

    # Get Hostinger client
    client = get_hostinger_client(tenant)
    if not client:
        return False

    try:
        # Update inventory in Hostinger
        client.update_inventory(
            item_id=mapping.platform_listing_id,
            quantity=max(0, qty),
        )

        # Update last synced timestamp
        ChannelSkuMapping.objects.filter(pk=mapping.pk).update(
            last_synced_at=timezone.now()
        )

        logger.info(
            'Hostinger inventory updated for %s: qty=%s',
            mapping.platform_listing_id, qty
        )
        return True

    except Exception as exc:
        logger.error(
            'Hostinger inventory push failed for %s: %s',
            product_id, exc
        )
        return False


def push_inventory_bulk(
    tenant,
    updates: list[dict],
) -> dict:
    """
    Push inventory updates in bulk to Hostinger.

    Args:
        tenant: The tenant object
        updates: List of dicts with {product_id, variant_id, qty}

    Returns:
        Dict with {success_count, failed_count, errors}
    """
    from .hostinger_client import HostingerApiError

    results = {
        'success_count': 0,
        'failed_count': 0,
        'errors': [],
    }

    client = get_hostinger_client(tenant)
    if not client:
        results['errors'].append('Hostinger not configured')
        return results

    # Build bulk update payload
    bulk_items = []
    for update in updates:
        mapping = ChannelSkuMapping.objects.filter(
            tenant=tenant,
            product_id=update['product_id'],
            variant_id=update.get('variant_id'),
            platform='HOSTINGER',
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
            'item_id': mapping.platform_listing_id,
            'quantity': max(0, update['qty']),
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
            platform_listing_id__in=[i['item_id'] for i in bulk_items]
        ).update(last_synced_at=timezone.now())

    except HostingerApiError as exc:
        results['failed_count'] = len(bulk_items)
        results['errors'].append(str(exc))
        logger.error('Hostinger bulk inventory update failed: %s', exc)

    return results


def pull_orders(
    tenant,
    limit: int = 100,
    offset: int = 0,
    status: Optional[str] = None,
) -> dict:
    """
    Pull orders from Hostinger.

    Args:
        tenant: The tenant object
        limit: Maximum orders to fetch
        offset: Pagination offset
        status: Optional status filter

    Returns:
        Dict with {orders: [...], total: int, has_more: bool}
    """
    from .hostinger_client import HostingerApiError

    client = get_hostinger_client(tenant)
    if not client:
        return {'orders': [], 'total': 0, 'has_more': False, 'error': 'Hostinger not configured'}

    try:
        response = client.list_orders(
            limit=limit,
            offset=offset,
            status=status,
        )

        orders = response.get('orders', [])
        total = response.get('total', 0)
        has_more = (offset + len(orders)) < total

        return {
            'orders': orders,
            'total': total,
            'has_more': has_more,
        }

    except HostingerApiError as exc:
        logger.error('Hostinger orders pull failed: %s', exc)
        return {
            'orders': [],
            'total': 0,
            'has_more': False,
            'error': str(exc),
        }


def sync_order(tenant, hostinger_order_id: str) -> dict:
    """
    Sync a specific order from Hostinger.

    Args:
        tenant: The tenant object
        hostinger_order_id: The Hostinger order ID

    Returns:
        Dict with {success: bool, order_id: str, error: str}
    """
    from .hostinger_client import HostingerApiError, normalize_hostinger_order

    client = get_hostinger_client(tenant)
    if not client:
        return {'success': False, 'error': 'Hostinger not configured'}

    try:
        # Fetch order from Hostinger
        hostinger_order = client.get_order(hostinger_order_id)

        # Normalize the order data
        normalized = normalize_hostinger_order(hostinger_order, tenant)

        # Return the normalized order for ingestion
        return {
            'success': True,
            'order': normalized,
            'hostinger_order_id': hostinger_order_id,
        }

    except HostingerApiError as exc:
        logger.error('Hostinger order sync failed: %s', exc)
        return {'success': False, 'error': str(exc)}


def ping(tenant) -> tuple[bool, int, str]:
    """
    Ping Hostinger API to check connectivity.

    Returns:
        Tuple of (reachable: bool, response_ms: int, error: str)
    """
    import time

    from .hostinger_client import HostingerApiError

    api_key = TenantSettings.get(tenant, 'hostinger_api_key', '')
    if not api_key:
        return False, 0, 'Not configured'

    client = get_hostinger_client(tenant)
    if not client:
        return False, 0, 'Not configured'

    start = time.time()
    try:
        # Query for orders to test connectivity
        client.list_orders(limit=1)
        ms = int((time.time() - start) * 1000)
        return True, ms, ''
    except HostingerApiError as exc:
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
    Backfill orders from Hostinger for the specified number of days.

    Args:
        tenant: The tenant object
        days: Number of days to backfill
        per_page: Orders per page

    Returns:
        Dict with {synced: int, failed: int, errors: [...]}
    """
    from datetime import datetime, timedelta

    from .hostinger_client import HostingerApiError

    client = get_hostinger_client(tenant)
    if not client:
        return {'synced': 0, 'failed': 0, 'errors': ['Hostinger not configured']}

    results = {
        'synced': 0,
        'failed': 0,
        'errors': [],
    }

    offset = 0

    while True:
        try:
            response = pull_orders(tenant, limit=per_page, offset=offset)

            if 'error' in response:
                results['errors'].append(response['error'])
                break

            orders = response.get('orders', [])

            for hostinger_order in orders:
                try:
                    result = sync_order(tenant, hostinger_order.get('id'))
                    if result['success']:
                        results['synced'] += 1
                    else:
                        results['failed'] += 1
                        results['errors'].append(result.get('error', 'Unknown error'))
                except Exception as exc:
                    results['failed'] += 1
                    results['errors'].append(str(exc))

            if not response.get('has_more'):
                break

            offset += len(orders)

        except HostingerApiError as exc:
            results['errors'].append(str(exc))
            break

    logger.info(
        'Hostinger backfill complete for tenant %s: synced=%s, failed=%s',
        tenant.id, results['synced'], results['failed']
    )

    return results
