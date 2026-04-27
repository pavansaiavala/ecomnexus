"""
Meta Commerce connector for Facebook Shops and Instagram Shopping via Meta Graph API.

Credentials (TenantSettings):
  - meta_access_token: Meta Graph API access token
  - meta_catalog_id: Commerce catalog ID for products/orders
  - meta_business_id: Meta Business account ID for orders
  - meta_phone_number_id: WhatsApp Business phone number ID for messaging
  - meta_webhook_verify_token: Token for webhook verification

API: https://graph.facebook.com/v18.0/
"""
import logging
import time
from datetime import datetime, timedelta

import requests

from apps.nexus_core.models import TenantSettings

logger = logging.getLogger(__name__)

BASE_URL = "https://graph.facebook.com/v18.0"


def _get_access_token(tenant) -> str:
    """Get Meta access token from TenantSettings."""
    return TenantSettings.get(tenant, 'meta_access_token', '')


def push_inventory(tenant, product_id: str, variant_id: str, qty: int) -> bool:
    """
    Push inventory quantity to Meta Commerce catalog.

    Uses ChannelSkuMapping.platform_listing_id as the retailer_id
    to update product availability in the Meta catalog.
    """
    from apps.nexus_marketplace.models import ChannelSkuMapping

    token = _get_access_token(tenant)
    catalog_id = TenantSettings.get(tenant, 'meta_catalog_id', '')

    if not token or not catalog_id:
        logger.debug('Meta credentials not configured for tenant %s', tenant.id)
        return False

    mapping = ChannelSkuMapping.objects.filter(
        tenant=tenant,
        product_id=product_id,
        variant_id=variant_id,
        platform='META',
        is_active=True,
        sync_enabled=True,
    ).first()

    if not mapping:
        logger.debug(
            'No META channel mapping for product %s variant %s tenant %s',
            product_id, variant_id, tenant.id
        )
        return False

    url = f"{BASE_URL}/{catalog_id}/products"
    headers = {
        'Authorization': f'Bearer {token}',
        'Content-Type': 'application/json',
    }

    payload = {
        'retailer_id': mapping.platform_listing_id,
        'availability': 'in stock' if qty > 0 else 'out of stock',
        'inventory': qty,
    }

    try:
        response = requests.post(url, json=payload, headers=headers, timeout=15)
        response.raise_for_status()

        from django.utils import timezone
        ChannelSkuMapping.objects.filter(pk=mapping.pk).update(last_synced_at=timezone.now())

        logger.info(
            'Meta inventory push success for %s (catalog %s): qty=%s',
            mapping.platform_listing_id, catalog_id, qty
        )
        return True

    except requests.exceptions.HTTPError as exc:
        error_data = exc.response.json() if exc.response else {}
        logger.error(
            'Meta inventory push failed for %s: HTTP %s - %s',
            mapping.platform_listing_id,
            exc.response.status_code if exc.response else 'N/A',
            error_data.get('error', {}).get('message', str(exc))
        )
        return False

    except Exception as exc:
        logger.error(
            'Meta inventory push failed for %s: %s',
            mapping.platform_listing_id, exc
        )
        return False


def pull_orders(tenant) -> list[dict]:
    """
    Pull orders from Meta Commerce API for the last 24 hours.

    Returns list of order dicts with order details.
    """
    token = _get_access_token(tenant)
    business_id = TenantSettings.get(tenant, 'meta_business_id', '')

    if not token or not business_id:
        logger.debug('Meta business credentials not configured for tenant %s', tenant.id)
        return []

    created_after = (datetime.utcnow() - timedelta(hours=24)).strftime('%Y-%m-%dT%H:%M:%S')

    url = f"{BASE_URL}/{business_id}/orders"
    headers = {
        'Authorization': f'Bearer {token}',
    }
    params = {
        'filters': f'[{{"field":"created_at","op":"gte","value":"{created_after}"}}]',
        'fields': 'id,order_id,created_at,updated_at,status,total_amount,currency,buyer_details,channel,shipping_details,estimated_payment_details',
    }

    orders = []
    next_url = url

    try:
        while next_url:
            response = requests.get(
                next_url,
                headers=headers,
                params=params if next_url == url else None,
                timeout=15
            )
            response.raise_for_status()
            data = response.json()

            for order in data.get('data', []):
                orders.append({
                    'external_order_id': order.get('order_id') or order.get('id'),
                    'platform': 'META',
                    'status': _map_meta_status(order.get('status', '')),
                    'order_date': order.get('created_at'),
                    'total_amount': order.get('total_amount', {}).get('amount', '0'),
                    'currency': order.get('total_amount', {}).get('currency', 'USD'),
                    'buyer_email': order.get('buyer_details', {}).get('email'),
                    'buyer_name': order.get('buyer_details', {}).get('name'),
                    'shipping_address': order.get('shipping_details', {}),
                    'channel': order.get('channel', ''),
                    'raw_data': order,
                })

            next_url = data.get('paging', {}).get('next')
            params = None

        logger.info('Meta orders pulled for tenant %s: %d orders', tenant.id, len(orders))
        return orders

    except requests.exceptions.HTTPError as exc:
        error_data = exc.response.json() if exc.response else {}
        logger.error(
            'Meta orders pull failed for tenant %s: HTTP %s - %s',
            tenant.id,
            exc.response.status_code if exc.response else 'N/A',
            error_data.get('error', {}).get('message', str(exc))
        )
        return []

    except Exception as exc:
        logger.error('Meta orders pull failed for tenant %s: %s', tenant.id, exc)
        return []


def _map_meta_status(meta_status: str) -> str:
    """Map Meta order status to internal status."""
    status_map = {
        'CREATED': 'PENDING',
        'IN_PROGRESS': 'CONFIRMED',
        'SHIPPED': 'SHIPPED',
        'COMPLETED': 'DELIVERED',
        'CANCELLED': 'CANCELLED',
        'REFUNDED': 'RETURNED',
    }
    return status_map.get(meta_status.upper(), 'PENDING')


def ping(tenant) -> tuple[bool, int, str]:
    """
    Test connectivity to Meta Graph API.

    Returns:
        tuple: (reachable: bool, response_ms: int, error_message: str)
    """
    token = _get_access_token(tenant)

    if not token:
        return False, 0, 'Not configured - missing access token'

    start = time.time()

    try:
        url = f"{BASE_URL}/me"
        headers = {'Authorization': f'Bearer {token}'}
        response = requests.get(url, headers=headers, timeout=10)
        ms = int((time.time() - start) * 1000)

        if response.status_code == 200:
            return True, ms, ''
        else:
            error_data = response.json() if response.content else {}
            error_msg = error_data.get('error', {}).get('message', f'HTTP {response.status_code}')
            return False, ms, error_msg

    except requests.exceptions.Timeout:
        ms = int((time.time() - start) * 1000)
        return False, ms, 'Connection timeout'

    except Exception as exc:
        ms = int((time.time() - start) * 1000)
        return False, ms, str(exc)[:200]


def send_message(tenant, phone: str, template_name: str, language: str, params: dict) -> bool:
    """
    Send a WhatsApp template message via Meta Business API.

    Args:
        tenant: The tenant object
        phone: Recipient phone number with country code (e.g., '15551234567')
        template_name: Name of the WhatsApp template registered in Meta
        language: Language code (e.g., 'en_US', 'en', 'hi')
        params: Optional template parameters

    Returns:
        bool: True if message was sent successfully
    """
    token = _get_access_token(tenant)
    phone_number_id = TenantSettings.get(tenant, 'meta_phone_number_id', '')

    if not token or not phone_number_id:
        logger.debug('Meta WhatsApp credentials not configured for tenant %s', tenant.id)
        return False

    url = f"{BASE_URL}/{phone_number_id}/messages"
    headers = {
        'Authorization': f'Bearer {token}',
        'Content-Type': 'application/json',
    }

    payload = {
        'messaging_product': 'whatsapp',
        'recipient_type': 'individual',
        'to': phone,
        'type': 'template',
        'template': {
            'name': template_name,
            'language': {'code': language},
        },
    }

    if params:
        components = []
        for key, value in params.items():
            if isinstance(value, list):
                parameters = [{'type': 'text', 'text': str(v)} for v in value]
            else:
                parameters = [{'type': 'text', 'text': str(value)}]
            components.append({
                'type': 'body',
                'parameters': parameters,
            })
        if components:
            payload['template']['components'] = components

    try:
        response = requests.post(url, json=payload, headers=headers, timeout=15)
        response.raise_for_status()

        result = response.json()
        logger.info(
            'Meta WhatsApp message sent to %s using template %s: %s',
            phone, template_name, result.get('messages', [{}])[0].get('id', 'unknown')
        )
        return True

    except requests.exceptions.HTTPError as exc:
        error_data = exc.response.json() if exc.response else {}
        logger.error(
            'Meta WhatsApp message failed for %s: HTTP %s - %s',
            phone,
            exc.response.status_code if exc.response else 'N/A',
            error_data.get('error', {}).get('message', str(exc))
        )
        return False

    except Exception as exc:
        logger.error('Meta WhatsApp message failed for %s: %s', phone, exc)
        return False
