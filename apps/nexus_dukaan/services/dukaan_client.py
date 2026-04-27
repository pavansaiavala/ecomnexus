"""
Dukaan API Client for Nexus Bridge.

Handles API Key authentication and API calls to Dukaan.
API Base: https://api.dukaan.io/v1
Auth: API Key (in X-API-Key header)
"""
import logging
from typing import Any, Optional

import requests

from apps.nexus_core.models import TenantSettings

logger = logging.getLogger(__name__)

DUKAAN_API_BASE = "https://api.dukaan.io/v1"


class DukaanAuthError(Exception):
    """Raised when Dukaan authentication fails."""
    pass


class DukaanApiError(Exception):
    """Raised when Dukaan API returns an error."""
    def __init__(self, message: str, status_code: int = None, response_body: str = None):
        super().__init__(message)
        self.status_code = status_code
        self.response_body = response_body


class DukaanClient:
    """
    Dukaan API client with API Key authentication.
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
        token = TenantSettings.get(self.tenant, 'dukaan_api_key', '')
        if token:
            return token

        raise DukaanAuthError("No Dukaan API key available")

    def _request(
        self,
        method: str,
        path: str,
        json_data: Optional[dict] = None,
        params: Optional[dict] = None,
    ) -> Any:
        """
        Make an authenticated request to Dukaan API.
        """
        api_key = self._get_api_key()
        url = f"{DUKAAN_API_BASE}{path}"
        headers = {
            'X-API-Key': api_key,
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
                raise DukaanApiError(
                    f"Dukaan API error: {response.status_code}",
                    status_code=response.status_code,
                    response_body=response.text,
                )

            if response.status_code == 204:
                return None

            return response.json()

        except requests.exceptions.RequestException as exc:
            logger.error("Dukaan API request failed: %s", exc)
            raise DukaanApiError(f"Request failed: {exc}")

    def get(self, path: str, params: Optional[dict] = None) -> Any:
        """Make a GET request to Dukaan API."""
        return self._request('GET', path, params=params)

    def post(self, path: str, json_data: dict) -> Any:
        """Make a POST request to Dukaan API."""
        return self._request('POST', path, json_data=json_data)

    def put(self, path: str, json_data: dict) -> Any:
        """Make a PUT request to Dukaan API."""
        return self._request('PUT', path, json_data=json_data)

    def patch(self, path: str, json_data: dict) -> Any:
        """Make a PATCH request to Dukaan API."""
        return self._request('PATCH', path, json_data=json_data)

    def delete(self, path: str) -> Any:
        """Make a DELETE request to Dukaan API."""
        return self._request('DELETE', path)

    # ─── Order API Methods ─────────────────────────────────────────

    def list_orders(
        self,
        limit: int = 100,
        page: int = 1,
        status: Optional[str] = None,
        since: Optional[str] = None,
    ) -> dict:
        """
        List orders from Dukaan.
        GET /orders
        """
        params = {
            'limit': limit,
            'page': page,
        }
        if status:
            params['status'] = status
        if since:
            params['created_after'] = since

        return self.get('/orders', params=params)

    def get_order(self, order_id: str) -> dict:
        """
        Get a specific order from Dukaan.
        GET /orders/{order_id}
        """
        return self.get(f'/orders/{order_id}')

    def update_order_status(self, order_id: str, status: str) -> dict:
        """
        Update order status in Dukaan.
        PATCH /orders/{order_id}
        """
        return self.patch(f'/orders/{order_id}', {'status': status})

    # ─── Inventory API Methods ─────────────────────────────────────

    def update_inventory(
        self,
        product_id: str,
        quantity: int,
        variant_id: Optional[str] = None,
    ) -> dict:
        """
        Update inventory quantity for a product.
        POST /inventory/update
        """
        payload = {
            'product_id': product_id,
            'quantity': quantity,
        }
        if variant_id:
            payload['variant_id'] = variant_id

        return self.post('/inventory/update', payload)

    def bulk_update_inventory(
        self,
        updates: list[dict],
    ) -> dict:
        """
        Bulk update inventory items.
        Each update dict should have: product_id, quantity, variant_id (optional)
        POST /inventory/bulk-update
        """
        payload = {
            'updates': updates,
        }
        return self.post('/inventory/bulk-update', payload)

    def get_inventory(self, product_id: str) -> dict:
        """
        Get inventory for a specific product.
        GET /inventory/{product_id}
        """
        return self.get(f'/inventory/{product_id}')

    # ─── Store API Methods ─────────────────────────────────────────

    def get_store_info(self) -> dict:
        """
        Get store information.
        GET /store
        """
        return self.get('/store')


# ─── Helper Functions ───────────────────────────────────────────────


def normalize_dukaan_order(dukaan_order: dict, tenant) -> dict:
    """
    Normalize Dukaan order format to Nexus OrderFactory payload format.

    Dukaan Order structure:
    {
        'order_id': 'order-id',
        'order_number': '10001',
        'created_at': '2024-01-15T10:30:00Z',
        'status': 'pending',
        'customer_details': {
            'name': 'John Doe',
            'email': 'john@example.com',
            'phone': '+1234567890',
        },
        'shipping_address': {
            'name': 'John Doe',
            'address_line_1': '...',
            'address_line_2': '...',
            'city': '...',
            'state': '...',
            'pincode': '...',
            'country': '...',
            'phone': '...',
        },
        'line_items': [...],
        'total_amount': 110.00,
        'subtotal': 100.00,
        'shipping_charges': 10.00,
        'discount_amount': 0.00,
        'payment_method': 'cod',
    }
    """
    from apps.nexus_orders.models import CommChannel, PaymentMethod

    customer = dukaan_order.get('customer_details', {})
    shipping = dukaan_order.get('shipping_address', {})

    # Map Dukaan payment method to Nexus payment method
    payment_map = {
        'online': PaymentMethod.CARD,
        'cod': PaymentMethod.COD,
        'cash': PaymentMethod.COD,
        'upi': PaymentMethod.CARD,
        'card': PaymentMethod.CARD,
        'netbanking': PaymentMethod.CARD,
        'wallet': PaymentMethod.CARD,
    }

    payment_method_str = dukaan_order.get('payment_method', '').lower()
    payment_method = payment_map.get(payment_method_str, PaymentMethod.PREPAID)

    # Map Dukaan status to Nexus status
    status_map = {
        'pending': 'CONFIRMED',
        'confirmed': 'CONFIRMED',
        'processing': 'PROCESSING',
        'packed': 'PACKED',
        'shipped': 'SHIPPED',
        'delivered': 'DELIVERED',
        'cancelled': 'CANCELLED',
        'refunded': 'CANCELLED',
        'returned': 'RETURNED',
    }

    dukaan_status = dukaan_order.get('status', 'pending').lower()
    nexus_status = status_map.get(dukaan_status, 'CONFIRMED')

    # Build shipping address
    shipping_address = {
        'name': shipping.get('name', customer.get('name', '')),
        'phone': shipping.get('phone', customer.get('phone', '')),
        'line1': shipping.get('address_line_1', ''),
        'line2': shipping.get('address_line_2', ''),
        'city': shipping.get('city', ''),
        'state': shipping.get('state', ''),
        'state_code': shipping.get('state_code', ''),
        'pincode': shipping.get('pincode', ''),
        'country': shipping.get('country', 'India'),
        'country_code': shipping.get('country_code', 'IN'),
    }

    # Build customer data
    customer_data = {
        'phone': customer.get('phone', ''),
        'email': customer.get('email', ''),
        'name': customer.get('name', ''),
    }

    # Process line items
    items = []
    for line_item in dukaan_order.get('line_items', []):
        items.append({
            'sku': line_item.get('sku', line_item.get('product_id', '')),
            'product_id': None,  # Resolved by OrderFactory via SKU
            'variant_id': None,
            'quantity': line_item.get('quantity', 1),
            'unit_price_paise': int(float(line_item.get('price', 0)) * 100),
            'line_discount_paise': int(float(line_item.get('discount', 0)) * 100),
        })

    # Get totals
    shipping_total = float(dukaan_order.get('shipping_charges', 0) or 0)
    discount_total = float(dukaan_order.get('discount_amount', 0) or 0)

    return {
        'customer': customer_data,
        'shipping_address': shipping_address,
        'items': items,
        'payment_method': payment_method,
        'comm_channel': CommChannel.EMAIL_SMS,
        'coupon_discount_paise': int(discount_total * 100),
        'shipping_paise': int(shipping_total * 100),
        'external_order_id': str(dukaan_order.get('order_number', dukaan_order.get('order_id', ''))),
        'source_metadata': {
            'platform': 'DUKAAN',
            'dukaan_order_id': dukaan_order.get('order_id', ''),
            'dukaan_order_number': dukaan_order.get('order_number', ''),
            'dukaan_status': dukaan_order.get('status', ''),
            'payment_method': dukaan_order.get('payment_method', ''),
        },
        'return_window_days': 30,  # Dukaan default return window
    }
