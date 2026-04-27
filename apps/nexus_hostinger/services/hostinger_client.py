"""
Hostinger API Client for Nexus Bridge.

Handles API Key authentication and API calls to Hostinger eCommerce.
API Base: https://api.hostinger.com/v2
Auth: API Key (Bearer token)
"""
import logging
from typing import Any, Optional

import requests

from apps.nexus_core.models import TenantSettings

logger = logging.getLogger(__name__)

HOSTINGER_API_BASE = "https://api.hostinger.com/v2"


class HostingerAuthError(Exception):
    """Raised when Hostinger authentication fails."""
    pass


class HostingerApiError(Exception):
    """Raised when Hostinger API returns an error."""
    def __init__(self, message: str, status_code: int = None, response_body: str = None):
        super().__init__(message)
        self.status_code = status_code
        self.response_body = response_body


class HostingerClient:
    """
    Hostinger API client with API Key authentication.
    """

    def __init__(self, tenant, api_key: Optional[str] = None):
        self.tenant = tenant
        self._api_key = api_key
        self._session = requests.Session()

    def _get_api_key(self) -> str:
        """Get API key from instance or TenantSettings."""
        if self._api_key:
            return self._api_key

        # Try to get from TenantSettings
        token = TenantSettings.get(self.tenant, 'hostinger_api_key', '')
        if token:
            return token

        raise HostingerAuthError("No Hostinger API key available")

    def _get_site_id(self) -> str:
        """Get site ID from TenantSettings."""
        site_id = TenantSettings.get(self.tenant, 'hostinger_site_id', '')
        if site_id:
            return site_id

        raise HostingerAuthError("No Hostinger site ID configured")

    def _request(
        self,
        method: str,
        path: str,
        json_data: Optional[dict] = None,
        params: Optional[dict] = None,
    ) -> Any:
        """
        Make an authenticated request to Hostinger API.
        """
        api_key = self._get_api_key()
        site_id = self._get_site_id()

        # Replace {site_id} placeholder in path
        path = path.replace('{site_id}', site_id)

        url = f"{HOSTINGER_API_BASE}{path}"
        headers = {
            'Authorization': f'Bearer {api_key}',
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        }

        try:
            response = self._session.request(
                method=method,
                url=url,
                headers=headers,
                json=json_data,
                params=params,
                timeout=30,
            )

            if not response.ok:
                raise HostingerApiError(
                    f"Hostinger API error: {response.status_code}",
                    status_code=response.status_code,
                    response_body=response.text,
                )

            if response.status_code == 204:
                return None

            return response.json()

        except requests.exceptions.RequestException as exc:
            logger.error("Hostinger API request failed: %s", exc)
            raise HostingerApiError(f"Request failed: {exc}")

    def get(self, path: str, params: Optional[dict] = None) -> Any:
        """Make a GET request to Hostinger API."""
        return self._request('GET', path, params=params)

    def post(self, path: str, json_data: dict) -> Any:
        """Make a POST request to Hostinger API."""
        return self._request('POST', path, json_data=json_data)

    def put(self, path: str, json_data: dict) -> Any:
        """Make a PUT request to Hostinger API."""
        return self._request('PUT', path, json_data=json_data)

    def patch(self, path: str, json_data: dict) -> Any:
        """Make a PATCH request to Hostinger API."""
        return self._request('PATCH', path, json_data=json_data)

    def delete(self, path: str) -> Any:
        """Make a DELETE request to Hostinger API."""
        return self._request('DELETE', path)

    # ─── Order API Methods ─────────────────────────────────────────

    def list_orders(
        self,
        limit: int = 100,
        offset: int = 0,
        status: Optional[str] = None,
    ) -> dict:
        """
        List orders from Hostinger.
        GET /sites/{site_id}/orders
        """
        params = {
            'limit': limit,
            'offset': offset,
        }
        if status:
            params['status'] = status

        return self.get('/sites/{site_id}/orders', params=params)

    def get_order(self, order_id: str) -> dict:
        """
        Get a specific order from Hostinger.
        GET /sites/{site_id}/orders/{order_id}
        """
        return self.get(f'/sites/{{site_id}}/orders/{order_id}')

    # ─── Inventory API Methods ─────────────────────────────────────

    def list_inventory(self, limit: int = 100, offset: int = 0) -> dict:
        """
        List inventory items from Hostinger.
        """
        params = {
            'limit': limit,
            'offset': offset,
        }
        return self.get('/sites/{site_id}/inventory', params=params)

    def get_inventory_item(self, item_id: str) -> dict:
        """
        Get a specific inventory item from Hostinger.
        """
        return self.get(f'/sites/{{site_id}}/inventory/{item_id}')

    def update_inventory(self, item_id: str, quantity: int) -> dict:
        """
        Update inventory quantity for an item.
        POST /sites/{site_id}/inventory/update
        """
        payload = {
            'item_id': item_id,
            'quantity': quantity,
        }
        return self.post('/sites/{site_id}/inventory/update', payload)

    def bulk_update_inventory(self, updates: list[dict]) -> dict:
        """
        Bulk update inventory items.
        Each update dict should have: item_id, quantity
        """
        payload = {
            'updates': updates,
        }
        return self.post('/sites/{site_id}/inventory/bulk-update', payload)


# ─── Order Normalization ─────────────────────────────────────────────


def normalize_hostinger_order(hostinger_order: dict, tenant) -> dict:
    """
    Normalize Hostinger order format to Nexus OrderFactory payload format.

    Hostinger Order structure:
    {
        'id': 'order-id',
        'number': '10001',
        'created_at': '2024-01-15T10:30:00Z',
        'status': 'pending' | 'processing' | 'completed' | 'cancelled',
        'customer': {
            'name': 'John Doe',
            'email': 'john@example.com',
            'phone': '+1234567890',
        },
        'items': [
            {
                'id': 'item-id',
                'product_id': 'product-id',
                'variant_id': 'variant-id',
                'sku': 'SKU123',
                'name': 'Product Name',
                'quantity': 2,
                'price': '100.00',
            }
        ],
        'total': '220.00',
        'subtotal': '200.00',
        'shipping': '20.00',
        'shipping_address': {
            'name': 'John Doe',
            'line1': '123 Main St',
            'line2': 'Apt 4B',
            'city': 'Mumbai',
            'state': 'Maharashtra',
            'postal_code': '400001',
            'country': 'IN',
            'phone': '+1234567890',
        },
        'payment_method': 'card' | 'cod' | 'upi',
        'payment_status': 'pending' | 'paid' | 'failed',
    }
    """
    from apps.nexus_orders.models import CommChannel, PaymentMethod

    customer = hostinger_order.get('customer', {})
    shipping_addr = hostinger_order.get('shipping_address', {})

    # Map Hostinger payment method to Nexus payment method
    payment_map = {
        'card': PaymentMethod.CARD,
        'credit_card': PaymentMethod.CARD,
        'debit_card': PaymentMethod.CARD,
        'cod': PaymentMethod.COD,
        'cash_on_delivery': PaymentMethod.COD,
        'upi': PaymentMethod.UPI,
        'wallet': PaymentMethod.WALLET,
        'netbanking': PaymentMethod.NETBANKING,
    }

    payment_method_str = hostinger_order.get('payment_method', '').lower()
    payment_method = payment_map.get(payment_method_str, PaymentMethod.PREPAID)

    # Map Hostinger status to Nexus status
    status_map = {
        'pending': 'CONFIRMED',
        'processing': 'PROCESSING',
        'completed': 'DELIVERED',
        'shipped': 'SHIPPED',
        'cancelled': 'CANCELLED',
        'refunded': 'CANCELLED',
        'on_hold': 'ON_HOLD',
    }

    hostinger_status = hostinger_order.get('status', 'pending')
    nexus_status = status_map.get(hostinger_status, 'CONFIRMED')

    # Build shipping address
    shipping_address = {
        'name': shipping_addr.get('name', customer.get('name', '')),
        'phone': shipping_addr.get('phone', customer.get('phone', '')),
        'line1': shipping_addr.get('line1', ''),
        'line2': shipping_addr.get('line2', ''),
        'city': shipping_addr.get('city', ''),
        'state': shipping_addr.get('state', ''),
        'pincode': shipping_addr.get('postal_code', ''),
        'country': shipping_addr.get('country', 'IN'),
    }

    # Build customer data
    customer_data = {
        'phone': customer.get('phone', ''),
        'email': customer.get('email', ''),
        'name': customer.get('name', ''),
    }

    # Process line items
    items = []
    for line_item in hostinger_order.get('items', []):
        items.append({
            'sku': line_item.get('sku', line_item.get('product_id', '')),
            'product_id': None,  # Resolved by OrderFactory via SKU
            'variant_id': None,
            'quantity': line_item.get('quantity', 1),
            'unit_price_paise': int(float(line_item.get('price', '0')) * 100),
            'line_discount_paise': 0,  # Calculate from discounts if present
        })

    # Get totals
    shipping_total = float(hostinger_order.get('shipping', '0') or 0)
    discount_total = float(hostinger_order.get('discount', '0') or 0)

    # Calculate return window (default 30 days)
    return_window_days = 30

    return {
        'customer': customer_data,
        'shipping_address': shipping_address,
        'items': items,
        'payment_method': payment_method,
        'comm_channel': CommChannel.EMAIL_SMS,
        'coupon_discount_paise': int(discount_total * 100),
        'shipping_paise': int(shipping_total * 100),
        'external_order_id': str(hostinger_order.get('number', hostinger_order.get('id', ''))),
        'source_metadata': {
            'platform': 'HOSTINGER',
            'hostinger_order_id': hostinger_order.get('id', ''),
            'hostinger_order_number': hostinger_order.get('number', ''),
            'hostinger_status': hostinger_status,
            'hostinger_payment_status': hostinger_order.get('payment_status', ''),
            'return_window_days': return_window_days,
        },
        'order_status': nexus_status,
        'order_date': hostinger_order.get('created_at'),
    }
