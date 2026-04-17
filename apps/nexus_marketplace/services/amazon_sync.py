"""
Amazon SP-API inventory sync and order pull.
Credentials: TenantSettings 'amazon_seller_id', 'amazon_marketplace_id',
             'amazon_access_key', 'amazon_secret_key', 'amazon_role_arn'
"""
import logging

logger = logging.getLogger(__name__)


def push_inventory(tenant, seller_sku: str, qty: int) -> bool:
    """
    Update Amazon FBM inventory via SP-API:
    PATCH /listings/2021-08-01/items/{sellerId}/{sku}
    Credentials via TenantSettings. Returns True on success.
    """
    from apps.nexus_core.models import TenantSettings
    import requests
    seller_id = TenantSettings.get(tenant, 'amazon_seller_id', '')
    marketplace_id = TenantSettings.get(tenant, 'amazon_marketplace_id', 'A21TJRUUN4KGV')  # India default
    access_key = TenantSettings.get(tenant, 'amazon_sp_access_token', '')
    if not all([seller_id, access_key]):
        return False
    try:
        url = f'https://sellingpartnerapi-fe.amazon.com/listings/2021-08-01/items/{seller_id}/{seller_sku}'
        headers = {
            'x-amz-access-token': access_key,
            'Content-Type': 'application/json',
            'x-amz-marketplace-id': marketplace_id,
        }
        payload = {
            'productType': 'PRODUCT',
            'patches': [{
                'op': 'replace',
                'path': '/attributes/fulfillment_availability',
                'value': [{'fulfillment_channel_code': 'DEFAULT', 'quantity': max(0, qty)}],
            }]
        }
        r = requests.patch(url, json=payload, headers=headers, timeout=20)
        r.raise_for_status()
        return True
    except Exception as exc:
        logger.error('Amazon inventory push failed for %s: %s', seller_sku, exc)
        return False


def pull_orders(tenant) -> list[dict]:
    """Pull recent Amazon orders via SP-API orders endpoint. Returns list of order dicts."""
    from apps.nexus_core.models import TenantSettings
    import requests
    from datetime import datetime, timedelta, timezone as tz
    access_token = TenantSettings.get(tenant, 'amazon_sp_access_token', '')
    marketplace_id = TenantSettings.get(tenant, 'amazon_marketplace_id', 'A21TJRUUN4KGV')
    if not access_token:
        return []
    try:
        created_after = (datetime.now(tz.utc) - timedelta(hours=2)).isoformat()
        url = 'https://sellingpartnerapi-fe.amazon.com/orders/v0/orders'
        headers = {'x-amz-access-token': access_token}
        params = {'MarketplaceIds': marketplace_id, 'CreatedAfter': created_after, 'OrderStatuses': 'Unshipped'}
        r = requests.get(url, headers=headers, params=params, timeout=20)
        r.raise_for_status()
        return r.json().get('payload', {}).get('Orders', [])
    except Exception as exc:
        logger.error('Amazon order pull failed: %s', exc)
        return []


def ping(tenant) -> tuple[bool, int, str]:
    """Ping Amazon SP-API. Returns (reachable, ms, error)."""
    import time
    import requests
    from apps.nexus_core.models import TenantSettings
    token = TenantSettings.get(tenant, 'amazon_sp_access_token', '')
    if not token:
        return False, 0, 'Not configured'
    start = time.time()
    try:
        r = requests.get('https://sellingpartnerapi-fe.amazon.com/sellers/v1/marketplaceParticipations',
                         headers={'x-amz-access-token': token}, timeout=10)
        ms = int((time.time() - start) * 1000)
        return r.status_code in (200, 403), ms, ''  # 403 = auth but reachable
    except Exception as e:
        return False, int((time.time() - start) * 1000), str(e)[:200]
