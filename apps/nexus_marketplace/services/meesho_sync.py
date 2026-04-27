"""
Meesho API integration for order and inventory sync.
Credentials stored in TenantSettings:
  meesho_api_key    — API Key for Bearer token authentication

API Base: https://api.meesho.com/v1
Authentication: Bearer token via Authorization header
"""
import logging
import time

import requests

from apps.nexus_core.models import TenantSettings

logger = logging.getLogger(__name__)

MEESHO_API_BASE = 'https://api.meesho.com/v1'
REQUEST_TIMEOUT = 20


def _get_headers(tenant) -> dict:
    """Build Meesho API headers with authentication."""
    api_key = TenantSettings.get(tenant, 'meesho_api_key', '')
    if not api_key:
        return {}
    return {
        'Authorization': f'Bearer {api_key}',
        'Content-Type': 'application/json',
        'Accept': 'application/json',
    }


def pull_orders(tenant) -> list[dict]:
    """
    Pull recent Meesho orders via GET /orders endpoint.
    Returns normalized list of order dicts.
    """
    from datetime import datetime, timedelta, timezone as tz

    headers = _get_headers(tenant)
    if not headers:
        logger.debug('Meesho API key not configured for tenant %s', tenant.id)
        return []

    try:
        created_after = (datetime.now(tz.utc) - timedelta(hours=24)).isoformat()
        url = f'{MEESHO_API_BASE}/orders'
        params = {
            'created_after': created_after,
            'status': 'pending,processing,ready_to_ship',
        }

        response = requests.get(
            url,
            headers=headers,
            params=params,
            timeout=REQUEST_TIMEOUT
        )
        response.raise_for_status()
        data = response.json()

        meesho_orders = data.get('data', []) if isinstance(data, dict) else data
        normalized_orders = []

        for meesho_order in meesho_orders:
            order_id = meesho_order.get('order_id') or meesho_order.get('id')
            if not order_id:
                continue

            items = []
            for item in meesho_order.get('items', []):
                normalized_item = {
                    'sku': item.get('sku') or item.get('product_sku'),
                    'quantity': int(item.get('quantity', 1)),
                    'price': float(item.get('price', 0) or item.get('unit_price', 0)),
                    'title': item.get('product_name') or item.get('name', ''),
                }
                items.append(normalized_item)

            shipping_address = meesho_order.get('shipping_address', {})
            normalized_order = {
                'platform': 'meesho',
                'source_marketplace': 'meesho',
                'platform_order_id': str(order_id),
                'customer_email': meesho_order.get('customer_email', ''),
                'customer_phone': meesho_order.get('customer_phone', ''),
                'customer_name': meesho_order.get('customer_name', ''),
                'items': items,
                'order_total': float(meesho_order.get('total_amount', 0)),
                'order_status': meesho_order.get('status', 'unknown'),
                'order_date': meesho_order.get('created_at') or meesho_order.get('order_date'),
                'shipping_address': {
                    'name': shipping_address.get('name', ''),
                    'line1': shipping_address.get('address_line1', ''),
                    'line2': shipping_address.get('address_line2', ''),
                    'city': shipping_address.get('city', ''),
                    'state': shipping_address.get('state', ''),
                    'pincode': shipping_address.get('pincode', ''),
                    'country': shipping_address.get('country', 'IN'),
                },
                'return_window_days': 7,
            }
            normalized_orders.append(normalized_order)

        logger.info(
            'Pulled %d Meesho orders for tenant %s',
            len(normalized_orders), tenant.id
        )
        return normalized_orders

    except requests.exceptions.HTTPError as e:
        logger.error(
            'Meesho order pull HTTP error for tenant %s: %s',
            tenant.id, e.response.status_code if e.response else 'unknown'
        )
        return []
    except Exception as exc:
        logger.error('Meesho order pull failed for tenant %s: %s', tenant.id, exc)
        return []


def push_inventory(tenant, sku: str, qty: int) -> bool:
    """
    Update Meesho inventory via POST /inventory/update endpoint.
    Returns True on success.
    """
    headers = _get_headers(tenant)
    if not headers:
        logger.debug('Meesho API key not configured for tenant %s', tenant.id)
        return False

    try:
        url = f'{MEESHO_API_BASE}/inventory/update'
        payload = {
            'sku': sku,
            'quantity': max(0, qty),
        }

        response = requests.post(
            url,
            json=payload,
            headers=headers,
            timeout=REQUEST_TIMEOUT
        )
        response.raise_for_status()

        logger.info(
            'Meesho inventory updated for SKU %s: qty=%d (tenant %s)',
            sku, qty, tenant.id
        )
        return True

    except requests.exceptions.HTTPError as e:
        logger.error(
            'Meesho inventory push HTTP error for %s: %s',
            sku, e.response.status_code if e.response else 'unknown'
        )
        return False
    except Exception as exc:
        logger.error('Meesho inventory push failed for %s: %s', sku, exc)
        return False


def ping(tenant) -> tuple[bool, int, str]:
    """
    Ping Meesho API to check connectivity.
    Returns (reachable, response_ms, error_message).
    """
    headers = _get_headers(tenant)
    if not headers:
        return False, 0, 'Not configured'

    start = time.time()
    try:
        url = f'{MEESHO_API_BASE}/orders'
        params = {'limit': 1}

        response = requests.get(
            url,
            headers=headers,
            params=params,
            timeout=10
        )
        elapsed_ms = int((time.time() - start) * 1000)

        if response.status_code == 200:
            return True, elapsed_ms, ''
        elif response.status_code in (401, 403):
            return True, elapsed_ms, 'Authentication failed'
        else:
            return False, elapsed_ms, f'HTTP {response.status_code}'

    except requests.exceptions.Timeout:
        elapsed_ms = int((time.time() - start) * 1000)
        return False, elapsed_ms, 'Request timeout'
    except Exception as e:
        elapsed_ms = int((time.time() - start) * 1000)
        return False, elapsed_ms, str(e)[:200]
