"""
Amazon SP-API integration with automatic LWA token refresh.
Credentials stored in TenantSettings:
  amazon_seller_id          — SP-API Seller ID
  amazon_marketplace_id     — default 'A21TJRUUN4KGV' (India)
  amazon_sp_access_token    — short-lived access token (cached, refreshed automatically)
  amazon_sp_refresh_token   — long-lived refresh token (set once by ops admin)
  amazon_sp_client_id       — LWA App client ID
  amazon_sp_client_secret   — LWA App client secret
  amazon_sp_token_expiry    — Unix timestamp when access token expires
"""
import logging
import time

logger = logging.getLogger(__name__)

SP_API_HOST = 'https://sellingpartnerapi-fe.amazon.com'
LWA_TOKEN_URL = 'https://api.amazon.com/auth/o2/token'
TOKEN_BUFFER_SECONDS = 300  # Refresh 5 minutes before expiry


def _get_valid_access_token(tenant) -> str:
    """
    Returns a valid SP-API access token, refreshing via LWA if expired or near expiry.
    Stores refreshed token in TenantSettings.
    """
    from apps.nexus_core.models import TenantSettings
    import requests

    access_token = TenantSettings.get(tenant, 'amazon_sp_access_token', '')
    token_expiry = TenantSettings.get(tenant, 'amazon_sp_token_expiry', 0)

    # Check if token is valid and not expiring soon
    now = int(time.time())
    if access_token and token_expiry and (int(token_expiry) - now) > TOKEN_BUFFER_SECONDS:
        return access_token

    # Need to refresh
    refresh_token = TenantSettings.get(tenant, 'amazon_sp_refresh_token', '')
    client_id = TenantSettings.get(tenant, 'amazon_sp_client_id', '')
    client_secret = TenantSettings.get(tenant, 'amazon_sp_client_secret', '')

    if not all([refresh_token, client_id, client_secret]):
        logger.warning(
            'Amazon SP-API refresh credentials not configured for tenant %s '
            '— set amazon_sp_refresh_token, amazon_sp_client_id, amazon_sp_client_secret in TenantSettings',
            tenant.id,
        )
        return access_token  # Return stale token; let caller handle 401

    try:
        r = requests.post(
            LWA_TOKEN_URL,
            data={
                'grant_type': 'refresh_token',
                'refresh_token': refresh_token,
                'client_id': client_id,
                'client_secret': client_secret,
            },
            timeout=15,
        )
        r.raise_for_status()
        data = r.json()

        new_token = data.get('access_token', '')
        expires_in = data.get('expires_in', 3600)
        new_expiry = int(time.time()) + expires_in

        # Persist refreshed token
        TenantSettings.set(tenant, 'amazon_sp_access_token', new_token, 'STRING')
        TenantSettings.set(tenant, 'amazon_sp_token_expiry', str(new_expiry), 'INTEGER')

        logger.info(
            'Amazon SP-API token refreshed for tenant %s (expires in %ds)',
            tenant.id, expires_in,
        )
        return new_token

    except Exception as exc:
        logger.error('Amazon SP-API token refresh failed for tenant %s: %s', tenant.id, exc)
        return access_token  # Return stale token


def push_inventory(tenant, seller_sku: str, qty: int) -> bool:
    """
    Update Amazon FBM inventory via SP-API:
    PATCH /listings/2021-08-01/items/{sellerId}/{sku}
    Credentials via TenantSettings. Returns True on success.
    """
    import requests
    from apps.nexus_core.models import TenantSettings

    seller_id = TenantSettings.get(tenant, 'amazon_seller_id', '')
    marketplace_id = TenantSettings.get(tenant, 'amazon_marketplace_id', 'A21TJRUUN4KGV')
    access_key = _get_valid_access_token(tenant)

    if not all([seller_id, access_key]):
        return False
    try:
        url = f'{SP_API_HOST}/listings/2021-08-01/items/{seller_id}/{seller_sku}'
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
    import requests
    from datetime import datetime, timedelta, timezone as tz
    from apps.nexus_core.models import TenantSettings

    access_token = _get_valid_access_token(tenant)
    marketplace_id = TenantSettings.get(tenant, 'amazon_marketplace_id', 'A21TJRUUN4KGV')

    if not access_token:
        return []
    try:
        created_after = (datetime.now(tz.utc) - timedelta(hours=2)).isoformat()
        url = f'{SP_API_HOST}/orders/v0/orders'
        headers = {'x-amz-access-token': access_token}
        params = {
            'MarketplaceIds': marketplace_id,
            'CreatedAfter': created_after,
            'OrderStatuses': 'Unshipped',
        }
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

    token = _get_valid_access_token(tenant)
    if not token:
        return False, 0, 'Not configured'
    start = time.time()
    try:
        r = requests.get(
            f'{SP_API_HOST}/sellers/v1/marketplaceParticipations',
            headers={'x-amz-access-token': token},
            timeout=10
        )
        ms = int((time.time() - start) * 1000)
        return r.status_code in (200, 403), ms, ''  # 403 = auth but reachable
    except Exception as e:
        return False, int((time.time() - start) * 1000), str(e)[:200]
