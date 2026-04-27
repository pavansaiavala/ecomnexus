"""
JioMart API integration with OAuth 2.0 client credentials flow.
Credentials stored in TenantSettings:
  jiomart_client_id       — OAuth App client ID
  jiomart_client_secret   — OAuth App client secret
  jiomart_access_token    — short-lived access token (cached, refreshed automatically)
  jiomart_token_expiry    — Unix timestamp when access token expires
"""
import logging
import time

logger = logging.getLogger(__name__)

JIOMART_API_BASE = 'https://api.jiomart.com/v1'
TOKEN_BUFFER_SECONDS = 300  # Refresh 5 minutes before expiry


def _get_valid_access_token(tenant) -> str:
    """
    Returns a valid JioMart access token, refreshing via OAuth 2.0 client credentials if expired.
    Stores refreshed token in TenantSettings.
    """
    from apps.nexus_core.models import TenantSettings
    import requests

    access_token = TenantSettings.get(tenant, 'jiomart_access_token', '')
    token_expiry = TenantSettings.get(tenant, 'jiomart_token_expiry', 0)

    # Check if token is valid and not expiring soon
    now = int(time.time())
    if access_token and token_expiry and (int(token_expiry) - now) > TOKEN_BUFFER_SECONDS:
        return access_token

    # Need to refresh
    client_id = TenantSettings.get(tenant, 'jiomart_client_id', '')
    client_secret = TenantSettings.get(tenant, 'jiomart_client_secret', '')

    if not all([client_id, client_secret]):
        logger.warning(
            'JioMart credentials not configured for tenant %s '
            '— set jiomart_client_id and jiomart_client_secret in TenantSettings',
            tenant.id,
        )
        return access_token  # Return stale token; let caller handle 401

    try:
        r = requests.post(
            f'{JIOMART_API_BASE}/oauth/token',
            data={
                'grant_type': 'client_credentials',
                'client_id': client_id,
                'client_secret': client_secret,
            },
            headers={'Content-Type': 'application/x-www-form-urlencoded'},
            timeout=15,
        )
        r.raise_for_status()
        data = r.json()

        new_token = data.get('access_token', '')
        expires_in = data.get('expires_in', 3600)
        new_expiry = int(time.time()) + expires_in

        # Persist refreshed token
        TenantSettings.set(tenant, 'jiomart_access_token', new_token, 'STRING')
        TenantSettings.set(tenant, 'jiomart_token_expiry', str(new_expiry), 'INTEGER')

        logger.info(
            'JioMart token refreshed for tenant %s (expires in %ds)',
            tenant.id, expires_in,
        )
        return new_token

    except Exception as exc:
        logger.error('JioMart token refresh failed for tenant %s: %s', tenant.id, exc)
        return access_token  # Return stale token


def push_inventory(tenant, seller_sku: str, qty: int) -> bool:
    """
    Update JioMart inventory via API:
    POST /inventory/update
    Credentials via TenantSettings. Returns True on success.
    """
    import requests

    access_token = _get_valid_access_token(tenant)
    if not access_token:
        return False

    try:
        url = f'{JIOMART_API_BASE}/inventory/update'
        headers = {
            'Authorization': f'Bearer {access_token}',
            'Content-Type': 'application/json',
        }
        payload = {
            'sku': seller_sku,
            'quantity': max(0, qty),
        }
        r = requests.post(url, json=payload, headers=headers, timeout=20)
        r.raise_for_status()
        return True
    except Exception as exc:
        logger.error('JioMart inventory push failed for %s: %s', seller_sku, exc)
        return False


def pull_orders(tenant) -> list[dict]:
    """
    Pull recent JioMart orders via API. Returns list of normalized order dicts.
    """
    import requests
    from datetime import datetime, timedelta, timezone as tz

    access_token = _get_valid_access_token(tenant)
    if not access_token:
        return []

    try:
        created_after = (datetime.now(tz.utc) - timedelta(hours=2)).isoformat()
        url = f'{JIOMART_API_BASE}/orders'
        headers = {'Authorization': f'Bearer {access_token}'}
        params = {
            'created_after': created_after,
            'status': 'pending',
        }
        r = requests.get(url, headers=headers, params=params, timeout=20)
        r.raise_for_status()
        jiomart_orders = r.json().get('orders', [])

        # Normalize orders to Nexus format
        normalized_orders = []
        for order in jiomart_orders:
            normalized = {
                'platform': 'jiomart',
                'source_marketplace': 'jiomart',
                'platform_order_id': order.get('id'),
                'customer_email': order.get('customer', {}).get('email'),
                'customer_phone': order.get('customer', {}).get('phone'),
                'customer_name': order.get('customer', {}).get('name'),
                'items': _normalize_items(order.get('items', [])),
                'order_total': order.get('total'),
                'order_status': order.get('status'),
                'order_date': order.get('created_at'),
                'shipping_address': _normalize_address(order.get('shipping_address', {})),
                'return_window_days': 14,
            }
            normalized_orders.append(normalized)

        return normalized_orders
    except Exception as exc:
        logger.error('JioMart order pull failed: %s', exc)
        return []


def _normalize_items(items: list[dict]) -> list[dict]:
    """Normalize JioMart order items to Nexus format."""
    normalized = []
    for item in items:
        normalized.append({
            'sku': item.get('sku'),
            'name': item.get('name'),
            'quantity': item.get('quantity'),
            'price': item.get('price'),
            'total': item.get('total'),
        })
    return normalized


def _normalize_address(addr: dict) -> dict:
    """Normalize JioMart address to Nexus format."""
    return {
        'name': addr.get('name'),
        'line1': addr.get('line1'),
        'line2': addr.get('line2'),
        'city': addr.get('city'),
        'state': addr.get('state'),
        'postal_code': addr.get('pincode'),
        'country': addr.get('country', 'IN'),
        'phone': addr.get('phone'),
    }


def ping(tenant) -> tuple[bool, int, str]:
    """Ping JioMart API. Returns (reachable, ms, error)."""
    import time
    import requests

    token = _get_valid_access_token(tenant)
    if not token:
        return False, 0, 'Not configured'

    start = time.time()
    try:
        r = requests.get(
            f'{JIOMART_API_BASE}/health',
            headers={'Authorization': f'Bearer {token}'},
            timeout=10
        )
        ms = int((time.time() - start) * 1000)
        return r.status_code in (200, 204), ms, ''
    except Exception as e:
        return False, int((time.time() - start) * 1000), str(e)[:200]
