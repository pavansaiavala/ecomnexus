"""
Real carrier API adapters — Shiprocket and Delhivery.
Called by CarrierRoutingService.auto_assign() instead of placeholder AWB.
Returns {awb, label_url, estimated_delivery_date} or raises on failure.
"""
import logging
import requests
from apps.nexus_core.models import TenantSettings

logger = logging.getLogger(__name__)


class ShiprocketAdapter:
    """Shiprocket REST API integration."""

    @classmethod
    def _get_token(cls, tenant) -> str:
        """Get or refresh Shiprocket auth token. Cached in TenantSettings."""
        cached = TenantSettings.get(tenant, 'shiprocket_auth_token', '')
        if cached:
            return cached
        email = TenantSettings.get(tenant, 'shiprocket_email', '')
        passwd = TenantSettings.get(tenant, 'shiprocket_password', '')
        if not all([email, passwd]):
            raise ValueError('Shiprocket credentials not configured')
        r = requests.post('https://apiv2.shiprocket.in/v1/external/auth/login',
                          json={'email': email, 'password': passwd}, timeout=15)
        r.raise_for_status()
        token = r.json().get('token', '')
        TenantSettings.set(tenant, 'shiprocket_auth_token', token, 'STRING')
        return token

    @classmethod
    def create_shipment(cls, tenant, order, carrier) -> dict:
        """Create Shiprocket order and return {awb, label_url, estimated_delivery_date}."""
        token = cls._get_token(tenant)
        addr = order.shipping_address or {}
        items = []
        weight = 0
        for li in order.line_items.filter(is_deleted=False):
            items.append({'name': li.product_name, 'sku': li.sku,
                          'units': li.quantity, 'selling_price': li.unit_price_paise / 100})
            weight += float(getattr(li.product, 'weight', 0) or 0) * li.quantity
        weight_kg = max(weight, 0.1)
        payload = {
            'order_id': order.order_number,
            'order_date': order.created_at.strftime('%Y-%m-%d %H:%M'),
            'pickup_location': TenantSettings.get(tenant, 'shiprocket_pickup_location', 'Primary'),
            'billing_customer_name': addr.get('name', ''),
            'billing_address': addr.get('line1', ''),
            'billing_city': addr.get('city', ''),
            'billing_state': addr.get('state', ''),
            'billing_country': addr.get('country', 'India'),
            'billing_pincode': addr.get('pincode', ''),
            'billing_email': getattr(order.customer, 'email', ''),
            'billing_phone': addr.get('phone', getattr(order.customer, 'phone', '')),
            'shipping_is_billing': True,
            'order_items': items,
            'payment_method': 'COD' if order.is_cod else 'Prepaid',
            'sub_total': order.grand_total_paise / 100,
            'weight': weight_kg,
        }
        headers = {'Authorization': f'Bearer {token}', 'Content-Type': 'application/json'}
        r = requests.post('https://apiv2.shiprocket.in/v1/external/orders/create/adhoc',
                          json=payload, headers=headers, timeout=20)
        if r.status_code == 401:
            TenantSettings.set(tenant, 'shiprocket_auth_token', '', 'STRING')
            raise ValueError('Shiprocket token expired — will refresh on next call')
        r.raise_for_status()
        data = r.json()
        return {
            'awb': data.get('awb_code', '') or data.get('shipment_id', ''),
            'label_url': data.get('label_url', ''),
            'estimated_delivery_date': data.get('expected_delivery', ''),
        }


class DelhiveryAdapter:
    """Delhivery REST API integration."""

    @classmethod
    def create_shipment(cls, tenant, order, carrier) -> dict:
        """Create Delhivery consignment. Returns {awb, label_url, estimated_delivery_date}."""
        import json as _json
        api_token = TenantSettings.get(tenant, 'delhivery_api_token', '')
        if not api_token:
            raise ValueError('Delhivery API token not configured')
        addr = order.shipping_address or {}
        consignment = {
            'name': addr.get('name', ''),
            'add': addr.get('line1', ''),
            'city': addr.get('city', ''),
            'state': addr.get('state', ''),
            'country': 'India',
            'pin': addr.get('pincode', ''),
            'phone': addr.get('phone', getattr(order.customer, 'phone', '')),
            'payment_mode': 'COD' if order.is_cod else 'Pre-paid',
            'cod_amount': order.grand_total_paise / 100 if order.is_cod else 0,
            'order': order.order_number,
            'shipment_width': 10,
            'shipment_height': 10,
            'shipment_depth': 10,
            'weight': 500,
            'quantity': order.line_items.filter(is_deleted=False).count(),
        }
        data = {
            'format': 'json',
            'data': _json.dumps({
                'shipments': [consignment],
                'pickup_location': {'name': TenantSettings.get(tenant, 'delhivery_pickup_name', 'Primary')}
            })
        }
        headers = {'Authorization': f'Token {api_token}', 'Content-Type': 'application/x-www-form-urlencoded'}
        r = requests.post('https://track.delhivery.com/api/cmu/create.json',
                          data=data, headers=headers, timeout=20)
        r.raise_for_status()
        result = r.json()
        packages = result.get('packages', [])
        awb = packages[0].get('waybill', '') if packages else ''
        return {'awb': awb, 'label_url': '', 'estimated_delivery_date': ''}
