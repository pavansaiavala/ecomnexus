"""
eBay REST API integration with OAuth 2.0 token management.
Credentials stored in TenantSettings:
  ebay_client_id         — eBay App client ID
  ebay_client_secret     — eBay App client secret
  ebay_user_token        — OAuth 2.0 user access token (valid ~18 months)
  ebay_token_expiry      — Unix timestamp when token expires
"""
import logging
import time
from typing import List, Dict, Any, Tuple, Optional

import requests

logger = logging.getLogger(__name__)

EBAY_API_HOST = 'https://api.ebay.com'
EBAY_TOKEN_URL = 'https://api.ebay.com/identity/v1/oauth2/token'
TOKEN_BUFFER_SECONDS = 300  # Refresh 5 minutes before expiry

# Status mapping from eBay to Nexus
STATUS_MAP = {
    'ACTIVE': 'processing',
    'IN_PROCESS': 'processing',
    'COMPLETED': 'shipped',
    'CANCELLED': 'cancelled',
    'CANCELLED_BY_BUYER': 'cancelled',
    'CANCELLED_BY_SELLER': 'cancelled',
    'FULFILLED': 'delivered',
    'IN_PROGRESS': 'processing',
    'PENDING': 'pending',
}


def _get_valid_access_token(tenant) -> str:
    """
    Returns a valid eBay API access token, refreshing via OAuth 2.0 if expired or near expiry.
    Stores refreshed token in TenantSettings.
    """
    from apps.nexus_core.models import TenantSettings

    access_token = TenantSettings.get(tenant, 'ebay_user_token', '')
    token_expiry = TenantSettings.get(tenant, 'ebay_token_expiry', 0)

    # Check if token is valid and not expiring soon
    now = int(time.time())
    if access_token and token_expiry and (int(token_expiry) - now) > TOKEN_BUFFER_SECONDS:
        return access_token

    # Need to refresh
    client_id = TenantSettings.get(tenant, 'ebay_client_id', '')
    client_secret = TenantSettings.get(tenant, 'ebay_client_secret', '')

    if not all([client_id, client_secret]):
        logger.warning(
            'eBay OAuth credentials not configured for tenant %s '
            '— set ebay_client_id, ebay_client_secret in TenantSettings',
            tenant.id,
        )
        return access_token  # Return stale token; let caller handle 401

    try:
        r = requests.post(
            EBAY_TOKEN_URL,
            headers={
                'Content-Type': 'application/x-www-form-urlencoded',
                'Authorization': f'Basic {_get_basic_auth_header(client_id, client_secret)}',
            },
            data={
                'grant_type': 'client_credentials',
                'scope': 'https://api.ebay.com/oauth/api_scope/sell.fulfillment.read https://api.ebay.com/oauth/api_scope/sell.inventory.readwrite',
            },
            timeout=15,
        )
        r.raise_for_status()
        data = r.json()

        new_token = data.get('access_token', '')
        expires_in = data.get('expires_in', 7200)
        new_expiry = int(time.time()) + expires_in

        # Persist refreshed token
        TenantSettings.set(tenant, 'ebay_user_token', new_token, 'STRING')
        TenantSettings.set(tenant, 'ebay_token_expiry', str(new_expiry), 'INTEGER')

        logger.info(
            'eBay token refreshed for tenant %s (expires in %ds)',
            tenant.id, expires_in,
        )
        return new_token

    except Exception as exc:
        logger.error('eBay token refresh failed for tenant %s: %s', tenant.id, exc)
        return access_token  # Return stale token


def _get_basic_auth_header(client_id: str, client_secret: str) -> str:
    """Encode client credentials for Basic Auth header."""
    import base64
    credentials = f'{client_id}:{client_secret}'
    return base64.b64encode(credentials.encode('utf-8')).decode('utf-8')


def _get_auth_headers(tenant) -> Dict[str, str]:
    """Get headers with authorization for eBay API requests."""
    token = _get_valid_access_token(tenant)
    return {
        'Authorization': f'Bearer {token}',
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'X-EBAY-C-MARKETPLACE-ID': 'EBAY_IN',  # Default to India marketplace
    }


def _normalize_order(ebay_order: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """
    Normalize an eBay order to Nexus order format.
    Returns None if order cannot be normalized.
    """
    try:
        order_id = ebay_order.get('orderId', '')
        if not order_id:
            return None

        # Get buyer info
        buyer = ebay_order.get('buyer', {})
        buyer_address = ebay_order.get('fulfillmentStartInstructions', [{}])[0].get('shippingStep', {}).get('shipTo', {})

        # Map status
        ebay_status = ebay_order.get('orderFulfillmentStatus', 'PENDING')
        order_status = STATUS_MAP.get(ebay_status, 'processing')

        # Get pricing
        pricing = ebay_order.get('pricingSummary', {})
        total = pricing.get('total', {})
        order_total = float(total.get('value', 0))
        currency = total.get('currency', 'INR')

        # Get line items
        items = []
        for line_item in ebay_order.get('lineItems', []):
            item = {
                'platform_item_id': line_item.get('lineItemId', ''),
                'sku': line_item.get('sku', ''),
                'title': line_item.get('title', ''),
                'quantity': line_item.get('quantity', 1),
                'unit_price': float(line_item.get('lineItemCost', {}).get('value', 0)),
                'total_price': float(line_item.get('lineItemCost', {}).get('value', 0)) * line_item.get('quantity', 1),
                'currency': currency,
            }
            items.append(item)

        # Build shipping address
        shipping_address = {
            'name': buyer_address.get('fullName', buyer.get('username', '')),
            'address_line_1': buyer_address.get('contactAddress', {}).get('addressLine1', ''),
            'address_line_2': buyer_address.get('contactAddress', {}).get('addressLine2', ''),
            'city': buyer_address.get('contactAddress', {}).get('city', ''),
            'state': buyer_address.get('contactAddress', {}).get('stateOrProvince', ''),
            'postal_code': buyer_address.get('contactAddress', {}).get('postalCode', ''),
            'country': buyer_address.get('contactAddress', {}).get('countryCode', 'IN'),
            'phone': buyer_address.get('phone', ''),
        }

        # Normalize order
        normalized = {
            'platform': 'ebay',
            'source_marketplace': 'ebay',
            'platform_order_id': order_id,
            'customer_email': buyer.get('email', ''),
            'customer_phone': buyer_address.get('phone', ''),
            'customer_name': buyer.get('username', ''),
            'items': items,
            'order_total': order_total,
            'currency': currency,
            'order_status': order_status,
            'order_date': ebay_order.get('creationDate', ''),
            'shipping_address': shipping_address,
            'return_window_days': 30,
            'raw_data': ebay_order,
        }

        return normalized

    except Exception as exc:
        logger.error('Failed to normalize eBay order: %s', exc)
        return None


def pull_orders(tenant) -> List[Dict[str, Any]]:
    """
    Pull recent eBay orders via Fulfillment API.
    Returns list of normalized order dicts.
    """
    from datetime import datetime, timedelta, timezone as tz

    access_token = _get_valid_access_token(tenant)
    if not access_token:
        return []

    try:
        # Get orders from last 2 hours (matching Amazon pattern)
        created_after = (datetime.now(tz.utc) - timedelta(hours=2)).strftime('%Y-%m-%dT%H:%M:%SZ')

        url = f'{EBAY_API_HOST}/sell/fulfillment/v1/order'
        headers = _get_auth_headers(tenant)
        params = {
            'filter': f'creationdate:[{created_after}]',
            'limit': 50,
            'offset': 0,
        }

        all_orders = []
        while True:
            r = requests.get(url, headers=headers, params=params, timeout=20)
            r.raise_for_status()
            data = r.json()

            orders = data.get('orders', [])
            if not orders:
                break

            for ebay_order in orders:
                normalized = _normalize_order(ebay_order)
                if normalized:
                    all_orders.append(normalized)

            # Check if there are more orders
            total = data.get('total', 0)
            params['offset'] += params['limit']
            if params['offset'] >= total:
                break

        logger.info('Pulled %d orders from eBay for tenant %s', len(all_orders), tenant.id)
        return all_orders

    except requests.exceptions.RequestException as exc:
        logger.error('eBay order pull failed for tenant %s: %s', tenant.id, exc)
        return []
    except Exception as exc:
        logger.error('Unexpected error pulling eBay orders for tenant %s: %s', tenant.id, exc)
        return []


def push_inventory(tenant, sku: str, qty: int) -> bool:
    """
    Update eBay inventory via Inventory API.
    PUT /sell/inventory/v1/inventory_item/{sku}
    Returns True on success.
    """
    access_token = _get_valid_access_token(tenant)
    if not access_token:
        return False

    try:
        url = f'{EBAY_API_HOST}/sell/inventory/v1/inventory_item/{sku}'
        headers = _get_auth_headers(tenant)

        # Get existing item to preserve other fields
        r = requests.get(url, headers=headers, timeout=15)

        if r.status_code == 200:
            # Item exists, update quantity
            existing_data = r.json()
            payload = {
                'availability': {
                    'shipToLocationAvailability': {
                        'quantity': max(0, qty)
                    }
                }
            }

            # Preserve condition and product data if they exist
            if 'condition' in existing_data:
                payload['condition'] = existing_data['condition']
            if 'product' in existing_data:
                payload['product'] = existing_data['product']

            r = requests.put(url, json=payload, headers=headers, timeout=20)
            r.raise_for_status()
            logger.debug('eBay inventory updated for SKU %s to qty %d', sku, qty)
            return True

        elif r.status_code == 404:
            # Item doesn't exist, cannot create via inventory push
            logger.warning('eBay inventory item not found for SKU %s', sku)
            return False

        else:
            r.raise_for_status()
            return False

    except requests.exceptions.RequestException as exc:
        logger.error('eBay inventory push failed for SKU %s: %s', sku, exc)
        return False
    except Exception as exc:
        logger.error('Unexpected error pushing eBay inventory for SKU %s: %s', sku, exc)
        return False


def ping(tenant) -> Tuple[bool, int, str]:
    """
    Ping eBay API to check connectivity.
    Returns (reachable, ms, error).
    """
    start = time.time()

    token = _get_valid_access_token(tenant)
    if not token:
        return False, 0, 'Not configured'

    try:
        # Use the Commerce Taxonomy API as a lightweight health check
        url = f'{EBAY_API_HOST}/commerce/taxonomy/v1/get_default_category_tree_id'
        headers = {
            'Authorization': f'Bearer {token}',
            'Accept': 'application/json',
        }
        params = {'marketplace_id': 'EBAY_IN'}

        r = requests.get(url, headers=headers, params=params, timeout=10)
        elapsed_ms = int((time.time() - start) * 1000)

        # 200 = success, 401/403 = auth error but reachable
        if r.status_code in (200, 401, 403):
            return True, elapsed_ms, ''
        else:
            return False, elapsed_ms, f'HTTP {r.status_code}'

    except requests.exceptions.Timeout:
        elapsed_ms = int((time.time() - start) * 1000)
        return False, elapsed_ms, 'Timeout'
    except requests.exceptions.RequestException as exc:
        elapsed_ms = int((time.time() - start) * 1000)
        return False, elapsed_ms, str(exc)[:200]
