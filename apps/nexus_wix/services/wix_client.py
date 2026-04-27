"""
Wix API Client for Nexus Bridge.

Handles OAuth 2.0 authentication, token refresh, and API calls to Wix.
API Base: https://www.wixapis.com/v1
OAuth: https://www.wix.com/oauth/authorize
"""
import logging
from datetime import datetime, timedelta
from typing import Any, Optional

import requests
from django.conf import settings

from apps.nexus_core.models import TenantSettings

logger = logging.getLogger(__name__)

WIX_API_BASE = "https://www.wixapis.com"
WIX_OAUTH_URL = "https://www.wix.com/oauth"


class WixAuthError(Exception):
    """Raised when Wix authentication fails."""
    pass


class WixApiError(Exception):
    """Raised when Wix API returns an error."""
    def __init__(self, message: str, status_code: int = None, response_body: str = None):
        super().__init__(message)
        self.status_code = status_code
        self.response_body = response_body


class WixClient:
    """
    Wix API client with OAuth 2.0 support.
    Handles token refresh automatically.
    """

    def __init__(self, tenant, access_token: Optional[str] = None):
        self.tenant = tenant
        self._access_token = access_token
        self._refresh_token = None
        self._token_expires_at = None
        self._session = requests.Session()

    def _get_credentials(self) -> tuple[str, str]:
        """Get client credentials from settings or TenantSettings."""
        client_id = TenantSettings.get(self.tenant, 'wix_client_id', '')
        client_secret = TenantSettings.get(self.tenant, 'wix_client_secret', '')

        if not client_id:
            client_id = getattr(settings, 'WIX_CLIENT_ID', '')
        if not client_secret:
            client_secret = getattr(settings, 'WIX_CLIENT_SECRET', '')

        return client_id, client_secret

    def _get_access_token(self) -> str:
        """Get valid access token, refreshing if necessary."""
        if self._access_token:
            return self._access_token

        # Try to get from TenantSettings
        token = TenantSettings.get(self.tenant, 'wix_access_token', '')
        if token:
            return token

        raise WixAuthError("No Wix access token available")

    def _is_token_expired(self) -> bool:
        """Check if current token is expired or about to expire."""
        if not self._token_expires_at:
            return False
        # Consider token expired 5 minutes before actual expiration
        return datetime.now() + timedelta(minutes=5) >= self._token_expires_at

    def refresh_token(self) -> str:
        """
        Refresh the access token using the refresh token.
        Returns the new access token.
        """
        refresh_token = TenantSettings.get(self.tenant, 'wix_refresh_token', '')
        if not refresh_token:
            raise WixAuthError("No refresh token available")

        client_id, client_secret = self._get_credentials()
        if not client_id or not client_secret:
            raise WixAuthError("Wix client credentials not configured")

        url = f"{WIX_OAUTH_URL}/access_token"
        payload = {
            'grant_type': 'refresh_token',
            'client_id': client_id,
            'client_secret': client_secret,
            'refresh_token': refresh_token,
        }

        try:
            response = requests.post(url, json=payload, timeout=30)
            response.raise_for_status()
            data = response.json()

            self._access_token = data['access_token']
            self._token_expires_at = datetime.now() + timedelta(seconds=data.get('expires_in', 3600))

            # Store new tokens
            TenantSettings.set(self.tenant, 'wix_access_token', self._access_token, 'STRING')
            TenantSettings.set(
                self.tenant,
                'wix_token_expires_at',
                self._token_expires_at.isoformat(),
                'STRING'
            )

            # Update refresh token if provided
            if 'refresh_token' in data:
                TenantSettings.set(self.tenant, 'wix_refresh_token', data['refresh_token'], 'STRING')

            logger.info("Wix token refreshed for tenant %s", self.tenant.id)
            return self._access_token

        except requests.exceptions.RequestException as exc:
            logger.error("Wix token refresh failed: %s", exc)
            raise WixAuthError(f"Token refresh failed: {exc}")

    def _request(
        self,
        method: str,
        path: str,
        json_data: Optional[dict] = None,
        params: Optional[dict] = None,
    ) -> Any:
        """
        Make an authenticated request to Wix API.
        Auto-refreshes token on 401 responses.
        """
        token = self._get_access_token()
        url = f"{WIX_API_BASE}{path}"
        headers = {
            'Authorization': f'Bearer {token}',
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

            # Handle token expiration
            if response.status_code == 401:
                token = self.refresh_token()
                headers['Authorization'] = f'Bearer {token}'
                response = self._session.request(
                    method=method,
                    url=url,
                    headers=headers,
                    json=json_data,
                    params=params,
                    timeout=30,
                )

            if not response.ok:
                raise WixApiError(
                    f"Wix API error: {response.status_code}",
                    status_code=response.status_code,
                    response_body=response.text,
                )

            if response.status_code == 204:
                return None

            return response.json()

        except requests.exceptions.RequestException as exc:
            logger.error("Wix API request failed: %s", exc)
            raise WixApiError(f"Request failed: {exc}")

    def get(self, path: str, params: Optional[dict] = None) -> Any:
        """Make a GET request to Wix API."""
        return self._request('GET', path, params=params)

    def post(self, path: str, json_data: dict) -> Any:
        """Make a POST request to Wix API."""
        return self._request('POST', path, json_data=json_data)

    def patch(self, path: str, json_data: dict) -> Any:
        """Make a PATCH request to Wix API."""
        return self._request('PATCH', path, json_data=json_data)

    def delete(self, path: str) -> Any:
        """Make a DELETE request to Wix API."""
        return self._request('DELETE', path)

    # ─── Order API Methods ─────────────────────────────────────────

    def list_orders(
        self,
        limit: int = 100,
        cursor: Optional[str] = None,
        sort_order: str = 'DESC',
    ) -> dict:
        """
        List orders from Wix.
        https://dev.wix.com/api/rest/wix-ecommerce/orders/query-orders
        """
        path = "/stores/v1/orders/query"
        payload = {
            'query': {
                'paging': {
                    'limit': limit,
                    'cursor': cursor,
                },
                'sort': [{'createdDate': sort_order}],
            }
        }
        return self.post(path, payload)

    def get_order(self, order_id: str) -> dict:
        """
        Get a specific order from Wix.
        https://dev.wix.com/api/rest/wix-ecommerce/orders/get-order
        """
        return self.get(f"/stores/v1/orders/{order_id}")

    def query_orders(
        self,
        filters: Optional[dict] = None,
        limit: int = 100,
        cursor: Optional[str] = None,
    ) -> dict:
        """
        Query orders with filters.
        """
        path = "/stores/v1/orders/query"
        payload = {
            'query': {
                'paging': {
                    'limit': limit,
                    'cursor': cursor,
                },
            }
        }
        if filters:
            payload['query']['filter'] = filters
        return self.post(path, payload)

    # ─── Inventory API Methods ─────────────────────────────────────

    def list_inventory_items(
        self,
        limit: int = 100,
        cursor: Optional[str] = None,
    ) -> dict:
        """
        List inventory items from Wix.
        https://dev.wix.com/api/rest/wix-ecommerce/inventory-items/query-inventory
        """
        path = "/stores/v1/inventoryItems/query"
        payload = {
            'query': {
                'paging': {
                    'limit': limit,
                    'cursor': cursor,
                },
            }
        }
        return self.post(path, payload)

    def get_inventory_item(self, inventory_item_id: str) -> dict:
        """
        Get a specific inventory item from Wix.
        """
        return self.get(f"/stores/v1/inventoryItems/{inventory_item_id}")

    def update_inventory(
        self,
        inventory_item_id: str,
        quantity: int,
        track_quantity: bool = True,
    ) -> dict:
        """
        Update inventory quantity for an item.
        https://dev.wix.com/api/rest/wix-ecommerce/inventory-items/update-inventory
        """
        path = f"/stores/v1/inventoryItems/{inventory_item_id}"
        payload = {
            'inventoryItem': {
                'quantity': quantity,
                'trackQuantity': track_quantity,
            },
        }
        return self.patch(path, payload)

    def bulk_update_inventory(
        self,
        updates: list[dict],
    ) -> dict:
        """
        Bulk update inventory items.
        Each update dict should have: inventoryItemId, quantity, trackQuantity
        """
        path = "/stores/v1/inventoryItems/bulkUpdate"
        payload = {
            'inventoryItems': updates,
        }
        return self.post(path, payload)

    # ─── Product API Methods ───────────────────────────────────────

    def list_products(
        self,
        limit: int = 100,
        cursor: Optional[str] = None,
    ) -> dict:
        """
        List products from Wix.
        https://dev.wix.com/api/rest/wix-ecommerce/products/query-products
        """
        path = "/stores/v1/products/query"
        payload = {
            'query': {
                'paging': {
                    'limit': limit,
                    'cursor': cursor,
                },
            }
        }
        return self.post(path, payload)

    def get_product(self, product_id: str) -> dict:
        """
        Get a specific product from Wix.
        """
        return self.get(f"/stores/v1/products/{product_id}")


# ─── OAuth Helper Functions ─────────────────────────────────────────


def exchange_code_for_token(
    tenant,
    code: str,
    redirect_uri: str,
) -> dict:
    """
    Exchange OAuth authorization code for access token.
    Called during OAuth callback.
    """
    client_id = TenantSettings.get(tenant, 'wix_client_id', '')
    client_secret = TenantSettings.get(tenant, 'ix_client_secret', '')

    if not client_id or not client_secret:
        raise WixAuthError("Wix client credentials not configured")

    url = f"{WIX_OAUTH_URL}/access_token"
    payload = {
        'grant_type': 'authorization_code',
        'client_id': client_id,
        'client_secret': client_secret,
        'code': code,
        'redirect_uri': redirect_uri,
    }

    try:
        response = requests.post(url, json=payload, timeout=30)
        response.raise_for_status()
        data = response.json()

        # Store tokens
        TenantSettings.set(tenant, 'wix_access_token', data['access_token'], 'STRING')
        TenantSettings.set(tenant, 'wix_refresh_token', data.get('refresh_token', ''), 'STRING')
        TenantSettings.set(
            tenant,
            'wix_token_expires_at',
            (datetime.now() + timedelta(seconds=data.get('expires_in', 3600))).isoformat(),
            'STRING'
        )

        logger.info("Wix OAuth token exchange successful for tenant %s", tenant.id)
        return data

    except requests.exceptions.RequestException as exc:
        logger.error("Wix OAuth token exchange failed: %s", exc)
        raise WixAuthError(f"Token exchange failed: {exc}")


def normalize_wix_order(wix_order: dict, tenant) -> dict:
    """
    Normalize Wix order format to Nexus OrderFactory payload format.

    Wix Order structure:
    {
        'id': 'order-id',
        'number': '10001',
        'createdDate': '2024-01-15T10:30:00Z',
        'buyer': {
            'firstName': 'John',
            'lastName': 'Doe',
            'email': 'john@example.com',
            'phone': '+1234567890',
        },
        'shippingInfo': {
            'shipmentDetails': {
                'firstName': 'John',
                'lastName': 'Doe',
                'address': {
                    'fullAddress': {...},
                    'city': '...',
                    'country': '...',
                },
            },
        },
        'lineItems': [...],
        'totals': {
            'subtotal': {'amount': '100.00'},
            'total': {'amount': '110.00'},
            'shipping': {'amount': '10.00'},
        },
        'paymentStatus': 'PAID',
        'fulfillmentStatus': 'PENDING',
    }
    """
    from apps.nexus_orders.models import CommChannel, PaymentMethod

    buyer = wix_order.get('buyer', {})
    shipping_info = wix_order.get('shippingInfo', {})
    shipment_details = shipping_info.get('shipmentDetails', {})
    address = shipment_details.get('address', {})
    full_address = address.get('fullAddress', {})

    # Map Wix payment status to Nexus payment method
    payment_map = {
        'online': PaymentMethod.CARD,
        'offline': PaymentMethod.COD,
        'cash': PaymentMethod.COD,
    }

    # Get payment method from order
    payment_gateway = wix_order.get('paymentMethod', '').lower()
    payment_method = payment_map.get(payment_gateway, PaymentMethod.PREPAID)

    # Map Wix status to Nexus status
    fulfillment_status = wix_order.get('fulfillmentStatus', 'PENDING')
    status_map = {
        'PENDING': 'CONFIRMED',
        'ACCEPTED': 'CONFIRMED',
        'PROCESSING': 'PROCESSING',
        'READY_FOR_SHIPPING': 'PACKED',
        'SHIPPED': 'SHIPPED',
        'DELIVERED': 'DELIVERED',
        'CANCELLED': 'CANCELLED',
        'REFUNDED': 'CANCELLED',
    }

    # Build shipping address
    shipping_address = {
        'name': f"{shipment_details.get('firstName', '')} {shipment_details.get('lastName', '')}".strip(),
        'phone': shipment_details.get('phone', buyer.get('phone', '')),
        'line1': full_address.get('streetAddress', {}).get('number', ''),
        'line2': full_address.get('streetAddress', {}).get('name', ''),
        'city': full_address.get('city', ''),
        'state': full_address.get('subdivision', ''),
        'state_code': full_address.get('subdivisionCode', ''),
        'pincode': full_address.get('postalCode', ''),
        'country': full_address.get('country', ''),
        'country_code': full_address.get('countryCode', ''),
    }

    # Build customer data
    customer_data = {
        'phone': buyer.get('phone', ''),
        'email': buyer.get('email', ''),
        'name': f"{buyer.get('firstName', '')} {buyer.get('lastName', '')}".strip(),
    }

    # Process line items
    items = []
    for line_item in wix_order.get('lineItems', []):
        product_id = line_item.get('productId', '')
        variant_id = line_item.get('variantId', '')
        catalog_item = line_item.get('catalogReference', {})

        items.append({
            'sku': catalog_item.get('catalogItemId', product_id),
            'product_id': None,  # Resolved by OrderFactory via SKU
            'variant_id': None,
            'quantity': line_item.get('quantity', 1),
            'unit_price_paise': int(float(line_item.get('price', {}).get('amount', '0')) * 100),
            'line_discount_paise': 0,  # Calculate from discounts if present
        })

    # Get totals
    totals = wix_order.get('totals', {})
    shipping_total = float(totals.get('shipping', {}).get('amount', '0') or 0)
    discount_total = float(totals.get('discount', {}).get('amount', '0') or 0)

    return {
        'customer': customer_data,
        'shipping_address': shipping_address,
        'items': items,
        'payment_method': payment_method,
        'comm_channel': CommChannel.EMAIL_SMS,
        'coupon_discount_paise': int(discount_total * 100),
        'shipping_paise': int(shipping_total * 100),
        'external_order_id': str(wix_order.get('number', wix_order.get('id', ''))),
        'source_metadata': {
            'platform': 'WIX',
            'wix_order_id': wix_order.get('id', ''),
            'wix_order_number': wix_order.get('number', ''),
            'wix_status': fulfillment_status,
            'wix_payment_status': wix_order.get('paymentStatus', ''),
        },
    }
