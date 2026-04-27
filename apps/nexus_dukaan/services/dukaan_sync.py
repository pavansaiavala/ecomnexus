"""
Dukaan inventory sync using Dukaan REST API.
Pushes quantity to Dukaan inventory items via:
  POST /inventory/update
Credentials: TenantSettings 'dukaan_api_key'
"""
import logging
from typing import Optional

from apps.nexus_core.models import TenantSettings
from apps.nexus_marketplace.models import ChannelSkuMapping

logger = logging.getLogger(__name__)


def get_dukaan_client(tenant):
    """Get configured Dukaan client for tenant."""
    from .dukaan_client import DukaanClient, DukaanAuthError

    api_key = TenantSettings.get(tenant, 'dukaan_api_key', '')
    if not api_key:
        logger.debug('Dukaan API key not configured for tenant %s', tenant.id)
        return None

    return DukaanClient(tenant, api_key=api_key)


def push_inventory(
    tenant,
    product_id: str,
    variant_id: Optional[str],
    qty: int,
) -> bool:
    """
    Push inventory quantity for a product/variant to Dukaan.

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
        platform='DUKAAN',
        is_active=True,
        sync_enabled=True,
    ).first()

    if not mapping:
        logger.debug(
            'No active DUKAAN mapping for product %s variant %s',
            product_id, variant_id
        )
        return False

    # Get Dukaan client
    client = get_dukaan_client(tenant)
    if not client:
        return False

    try:
        # Update inventory in Dukaan
        client.update_inventory(
            product_id=mapping.platform_listing_id,
            quantity=max(0, qty),
            variant_id=mapping.platform_sku if variant_id else None,
        )

        # Update last synced timestamp
        ChannelSkuMapping.objects.filter(pk=mapping.pk).update(
            last_synced_at=timezone.now()
        )

        logger.info(
            'Dukaan inventory updated for %s: qty=%s',
            mapping.platform_listing_id, qty
        )
        return True

    except Exception as exc:
        logger.error(
            'Dukaan inventory push failed for %s: %s',
            product_id, exc
        )
        return False


def push_inventory_bulk(
    tenant,
    updates: list[dict],
) -> dict:
    """
    Push inventory updates in bulk to Dukaan.

    Args:
        tenant: The tenant object
        updates: List of dicts with {product_id, variant_id, qty}

    Returns:
        Dict with {success_count, failed_count, errors}
    """
    from .dukaan_client import DukaanApiError

    results = {
        'success_count': 0,
        'failed_count': 0,
        'errors': [],
    }

    client = get_dukaan_client(tenant)
    if not client:
        results['errors'].append('Dukaan not configured')
        return results

    # Build bulk update payload
    bulk_items = []
    for update in updates:
        mapping = ChannelSkuMapping.objects.filter(
            tenant=tenant,
            product_id=update['product_id'],
            variant_id=update.get('variant_id'),
            platform='DUKAAN',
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
            'product_id': mapping.platform_listing_id,
            'quantity': max(0, update['qty']),
            'variant_id': mapping.platform_sku if update.get('variant_id') else None,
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
            platform_listing_id__in=[i['product_id'] for i in bulk_items]
        ).update(last_synced_at=timezone.now())

    except DukaanApiError as exc:
        results['failed_count'] = len(bulk_items)
        results['errors'].append(str(exc))
        logger.error('Dukaan bulk inventory update failed: %s', exc)

    return results


def pull_orders(
    tenant,
    limit: int = 100,
    page: int = 1,
    since: Optional[str] = None,
    status: Optional[str] = None,
) -> dict:
    """
    Pull orders from Dukaan.

    Args:
        tenant: The tenant object
        limit: Maximum orders to fetch per page
        page: Page number
        since: ISO datetime to fetch orders since
        status: Filter by order status

    Returns:
        Dict with {orders: [...], next_page: int or None}
    """
    from .dukaan_client import DukaanApiError

    client = get_dukaan_client(tenant)
    if not client:
        return {'orders': [], 'next_page': None, 'error': 'Dukaan not configured'}

    try:
        response = client.list_orders(
            limit=limit,
            page=page,
            since=since,
            status=status,
        )

        orders = response.get('orders', [])
        has_next = response.get('has_next', False)
        next_page = page + 1 if has_next else None

        return {
            'orders': orders,
            'next_page': next_page,
        }

    except DukaanApiError as exc:
        logger.error('Dukaan orders pull failed: %s', exc)
        return {
            'orders': [],
            'next_page': None,
            'error': str(exc),
        }


def sync_order(tenant, dukaan_order_id: str) -> dict:
    """
    Sync a specific order from Dukaan.

    Args:
        tenant: The tenant object
        dukaan_order_id: The Dukaan order ID

    Returns:
        Dict with {success: bool, order_id: str, error: str}
    """
    from .dukaan_client import DukaanApiError, normalize_dukaan_order
    from apps.nexus_dukaan.ingest.dukaan import DukaanIngest

    client = get_dukaan_client(tenant)
    if not client:
        return {'success': False, 'error': 'Dukaan not configured'}

    try:
        # Fetch order from Dukaan
        dukaan_order = client.get_order(dukaan_order_id)

        # Normalize and ingest
        return DukaanIngest.ingest_order(
            tenant=tenant,
            dukaan_payload=dukaan_order,
        )

    except DukaanApiError as exc:
        logger.error('Dukaan order sync failed: %s', exc)
        return {'success': False, 'error': str(exc)}


def ping(tenant) -> tuple[bool, int, str]:
    """
    Ping Dukaan API to check connectivity.

    Returns:
        Tuple of (reachable: bool, response_ms: int, error: str)
    """
    import time

    from .dukaan_client import DukaanApiError

    api_key = TenantSettings.get(tenant, 'dukaan_api_key', '')
    if not api_key:
        return False, 0, 'Not configured'

    client = get_dukaan_client(tenant)
    if not client:
        return False, 0, 'Not configured'

    start = time.time()
    try:
        # Get store info to test connectivity
        client.get_store_info()
        ms = int((time.time() - start) * 1000)
        return True, ms, ''
    except DukaanApiError as exc:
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
    Backfill orders from Dukaan for the specified number of days.

    Args:
        tenant: The tenant object
        days: Number of days to backfill
        per_page: Orders per page

    Returns:
        Dict with {synced: int, failed: int, errors: [...]}
    """
    from datetime import datetime, timedelta

    from .dukaan_client import DukaanApiError
    from apps.nexus_dukaan.ingest.dukaan import DukaanIngest

    since = (datetime.now() - timedelta(days=days)).isoformat()

    client = get_dukaan_client(tenant)
    if not client:
        return {'synced': 0, 'failed': 0, 'errors': ['Dukaan not configured']}

    results = {
        'synced': 0,
        'failed': 0,
        'errors': [],
    }

    page = 1

    while True:
        try:
            response = pull_orders(tenant, limit=per_page, page=page, since=since)

            if 'error' in response:
                results['errors'].append(response['error'])
                break

            orders = response.get('orders', [])

            for dukaan_order in orders:
                try:
                    result = DukaanIngest.ingest_order(
                        tenant=tenant,
                        dukaan_payload=dukaan_order,
                    )
                    if result['success']:
                        results['synced'] += 1
                    else:
                        results['failed'] += 1
                        results['errors'].append(result.get('error', 'Unknown error'))
                except Exception as exc:
                    results['failed'] += 1
                    results['errors'].append(str(exc))

            next_page = response.get('next_page')
            if not next_page:
                break
            page = next_page

        except DukaanApiError as exc:
            results['errors'].append(str(exc))
            break

    logger.info(
        'Dukaan backfill complete for tenant %s: synced=%s, failed=%s',
        tenant.id, results['synced'], results['failed']
    )

    return results
