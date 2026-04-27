"""
Myntra Partner API integration with HMAC-SHA256 signature authentication.
Credentials stored in TenantSettings:
  myntra_api_key    — Partner API Key
  myntra_api_secret — Partner API Secret for HMAC signing
"""
import hmac
import hashlib
import logging
import time
from typing import List, Dict, Tuple

import requests

from apps.nexus_core.models import TenantSettings

logger = logging.getLogger(__name__)

MYNTRA_API_BASE = 'https://api.myntra.com/partner'
REQUEST_TIMEOUT = 20


def _generate_signature(api_key: str, api_secret: str, timestamp_ms: int) -> str:
    """
    Generate HMAC-SHA256 signature for Myntra API authentication.
    Signature = HMAC(api_secret, api_key + timestamp)
    """
    data = f"{api_key}{timestamp_ms}"
    return hmac.new(
        api_secret.encode('utf-8'),
        data.encode('utf-8'),
        hashlib.sha256
    ).hexdigest()


def _get_auth_headers(tenant) -> Dict[str, str]:
    """
    Build authentication headers for Myntra API requests.
    Includes X-API-Key, X-API-Signature, and X-API-Timestamp.
    """
    api_key = TenantSettings.get(tenant, 'myntra_api_key', '')
    api_secret = TenantSettings.get(tenant, 'myntra_api_secret', '')

    if not api_key or not api_secret:
        logger.warning(
            'Myntra API credentials not configured for tenant %s — '
            'set myntra_api_key and myntra_api_secret in TenantSettings',
            tenant.id,
        )
        return {}

    timestamp_ms = int(time.time() * 1000)
    signature = _generate_signature(api_key, api_secret, timestamp_ms)

    return {
        'X-API-Key': api_key,
        'X-API-Signature': signature,
        'X-API-Timestamp': str(timestamp_ms),
        'Content-Type': 'application/json',
        'Accept': 'application/json',
    }


def _normalize_order(myntra_order: Dict) -> Dict:
    """
    Normalize Myntra order format to Nexus Bridge standard order format.
    """
    shipping_address = myntra_order.get('shipping_address', {})

    items = []
    for item in myntra_order.get('items', []):
        items.append({
            'platform_line_item_id': item.get('item_id', ''),
            'sku': item.get('seller_sku', ''),
            'name': item.get('product_name', ''),
            'quantity': item.get('quantity', 1),
            'price': float(item.get('item_price', 0)),
            'tax': float(item.get('tax_amount', 0)),
        })

    return {
        'platform': 'myntra',
        'source_marketplace': 'myntra',
        'platform_order_id': myntra_order.get('order_id'),
        'customer_email': myntra_order.get('buyer_email'),
        'customer_phone': myntra_order.get('buyer_phone'),
        'customer_name': myntra_order.get('buyer_name'),
        'items': items,
        'order_total': float(myntra_order.get('order_total', 0)),
        'order_status': _map_status(myntra_order.get('status', '')),
        'order_date': myntra_order.get('created_at'),
        'shipping_address': {
            'name': shipping_address.get('name', ''),
            'line1': shipping_address.get('address_line1', ''),
            'line2': shipping_address.get('address_line2', ''),
            'city': shipping_address.get('city', ''),
            'state': shipping_address.get('state', ''),
            'postal_code': shipping_address.get('pincode', ''),
            'country': shipping_address.get('country', 'IN'),
            'phone': shipping_address.get('phone', ''),
        },
        'return_window_days': 30,
    }


def _map_status(myntra_status: str) -> str:
    """
    Map Myntra order status to Nexus Bridge standard status.
    """
    status_map = {
        'CREATED': 'pending',
        'PROCESSING': 'processing',
        'READY_TO_SHIP': 'ready_to_ship',
        'SHIPPED': 'shipped',
        'DELIVERED': 'delivered',
        'CANCELLED': 'cancelled',
        'RETURN_INITIATED': 'return_initiated',
        'RETURNED': 'returned',
        'REFUNDED': 'refunded',
    }
    return status_map.get(myntra_status.upper(), myntra_status.lower())


def ping(tenant) -> Tuple[bool, int, str]:
    """
    Ping Myntra Partner API to check connectivity and measure latency.
    Returns (reachable: bool, latency_ms: int, error_message: str).
    """
    headers = _get_auth_headers(tenant)
    if not headers:
        return False, 0, 'Not configured'

    start = time.time()
    try:
        # Myntra health check endpoint
        url = f"{MYNTRA_API_BASE}/health"
        response = requests.get(url, headers=headers, timeout=10)
        latency_ms = int((time.time() - start) * 1000)

        # 200 = healthy, 401/403 = auth valid but permission issue
        if response.status_code in (200, 401, 403):
            return True, latency_ms, ''
        else:
            return False, latency_ms, f'HTTP {response.status_code}'

    except requests.exceptions.Timeout:
        return False, int((time.time() - start) * 1000), 'Timeout'
    except requests.exceptions.ConnectionError as e:
        return False, int((time.time() - start) * 1000), f'Connection error: {str(e)[:100]}'
    except Exception as e:
        return False, int((time.time() - start) * 1000), str(e)[:200]


def pull_orders(tenant) -> List[Dict]:
    """
    Pull recent orders from Myntra Partner API.
    Returns list of normalized order dicts.
    """
    headers = _get_auth_headers(tenant)
    if not headers:
        logger.warning('Myntra not configured for tenant %s', tenant.id)
        return []

    try:
        # Fetch orders from last 2 hours
        url = f"{MYNTRA_API_BASE}/orders"
        params = {
            'from_date': int((time.time() - 7200) * 1000),  # 2 hours ago in ms
            'status': 'CREATED,PROCESSING,READY_TO_SHIP',
        }

        response = requests.get(
            url,
            headers=headers,
            params=params,
            timeout=REQUEST_TIMEOUT
        )
        response.raise_for_status()

        data = response.json()
        orders = data.get('orders', [])

        # Normalize each order to Nexus Bridge format
        normalized_orders = [_normalize_order(order) for order in orders]

        logger.info(
            'Pulled %d orders from Myntra for tenant %s',
            len(normalized_orders),
            tenant.id
        )
        return normalized_orders

    except requests.exceptions.HTTPError as e:
        logger.error('Myntra order pull failed for tenant %s: HTTP %s - %s',
                     tenant.id, e.response.status_code, e.response.text[:200])
        return []
    except Exception as e:
        logger.error('Myntra order pull failed for tenant %s: %s', tenant.id, e)
        return []


def push_inventory(tenant, sku: str, qty: int) -> bool:
    """
    Update inventory quantity for a seller SKU on Myntra.
    Returns True on success.
    """
    headers = _get_auth_headers(tenant)
    if not headers:
        logger.warning('Myntra not configured for tenant %s', tenant.id)
        return False

    try:
        url = f"{MYNTRA_API_BASE}/inventory/update"
        payload = {
            'inventory_updates': [{
                'seller_sku': sku,
                'inventory': max(0, qty),  # Ensure non-negative
            }]
        }

        response = requests.post(
            url,
            headers=headers,
            json=payload,
            timeout=REQUEST_TIMEOUT
        )
        response.raise_for_status()

        logger.info(
            'Myntra inventory updated for tenant %s: SKU=%s, qty=%d',
            tenant.id, sku, qty
        )
        return True

    except requests.exceptions.HTTPError as e:
        logger.error(
            'Myntra inventory push failed for tenant %s, SKU=%s: HTTP %s - %s',
            tenant.id, sku, e.response.status_code, e.response.text[:200]
        )
        return False
    except Exception as e:
        logger.error(
            'Myntra inventory push failed for tenant %s, SKU=%s: %s',
            tenant.id, sku, e
        )
        return False
