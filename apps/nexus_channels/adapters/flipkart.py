"""
Flipkart Marketplace API adapter.

API Base: https://api.flipkart.net/sell/v1
Auth: OAuth 2.0 (refresh_token flow)
Rate limit: 30 req/min
"""
from __future__ import annotations

import logging
import time
from datetime import datetime, timedelta, timezone as tz
from typing import Iterator, List

import requests

from apps.nexus_channels.adapters.base import (
    AbstractChannelAdapter,
    ChannelAddress,
    ChannelCustomer,
    ChannelFulfillment,
    ChannelInventoryUpdate,
    ChannelLineItem,
    ChannelOrder,
    ChannelPriceUpdate,
    ChannelProductPayload,
    ChannelRefund,
    ChannelReturn,
    HealthStatus,
    PushResult,
    WebhookRegistration,
)
from apps.nexus_channels.services.credentials import decrypt_credentials

logger = logging.getLogger(__name__)

FLIPKART_API_BASE = 'https://api.flipkart.net/sell/v1'
FLIPKART_OAUTH_URL = 'https://api.flipkart.net/oauth/token'
TOKEN_BUFFER_SECONDS = 300
REQUEST_TIMEOUT = 20


class FlipkartAdapter(AbstractChannelAdapter):
    """Flipkart marketplace adapter with OAuth token refresh."""

    channel_code = 'FLIPKART'
    supports_webhooks = False
    supports_inventory_push = True
    supports_price_push = False
    supports_fulfillment_push = True
    supports_refund_push = False
    supports_product_push = False
    rate_limit_per_minute = 30

    def __init__(self, connection):
        super().__init__(connection)
        creds = decrypt_credentials(connection.credentials)
        self.client_id = creds.get('client_id', '')
        self.client_secret = creds.get('client_secret', '')
        self.refresh_token = creds.get('refresh_token', '')
        self._access_token = creds.get('access_token', '')
        self._token_expiry = creds.get('token_expiry', 0)

    def _get_valid_token(self) -> str:
        """Return valid access token, refreshing if needed."""
        now = int(time.time())
        if self._access_token and self._token_expiry and (int(self._token_expiry) - now) > TOKEN_BUFFER_SECONDS:
            return self._access_token

        if not all([self.refresh_token, self.client_id, self.client_secret]):
            logger.warning('Flipkart OAuth credentials incomplete')
            return self._access_token

        try:
            r = requests.post(
                FLIPKART_OAUTH_URL,
                data={
                    'grant_type': 'refresh_token',
                    'refresh_token': self.refresh_token,
                    'client_id': self.client_id,
                    'client_secret': self.client_secret,
                },
                timeout=15,
            )
            r.raise_for_status()
            data = r.json()
            self._access_token = data.get('access_token', '')
            expires_in = data.get('expires_in', 86400)
            self._token_expiry = int(time.time()) + expires_in
            new_refresh = data.get('refresh_token', '')
            if new_refresh:
                self.refresh_token = new_refresh
            logger.info('Flipkart token refreshed (expires in %ds)', expires_in)
            return self._access_token
        except Exception as exc:
            logger.error('Flipkart token refresh failed: %s', exc)
            return self._access_token

    def _headers(self) -> dict:
        token = self._get_valid_token()
        return {
            'Authorization': f'Bearer {token}',
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        }

    def _request(self, method: str, endpoint: str, **kwargs):
        url = f'{FLIPKART_API_BASE}{endpoint}'
        headers = self._headers()
        headers.update(kwargs.pop('headers', {}))
        return requests.request(method, url, headers=headers, timeout=REQUEST_TIMEOUT, **kwargs)

    # ------------------------------------------------------------------
    # Webhooks (not supported)
    # ------------------------------------------------------------------

    def verify_webhook(self, headers: dict, body: bytes) -> bool:
        return False

    def parse_order_webhook(self, payload: dict) -> ChannelOrder:
        raise NotImplementedError('Flipkart does not support inbound webhooks')

    def parse_return_webhook(self, payload: dict) -> ChannelReturn:
        raise NotImplementedError('Flipkart does not support inbound webhooks')

    def register_webhooks(self, callback_url: str) -> List[WebhookRegistration]:
        return []

    # ------------------------------------------------------------------
    # Orders
    # ------------------------------------------------------------------

    def fetch_order(self, channel_order_id: str) -> ChannelOrder:
        resp = self._request('GET', f'/orders/{channel_order_id}')
        resp.raise_for_status()
        data = resp.json()
        items_data = self._request('GET', f'/orders/{channel_order_id}/items')
        data['orderItems'] = items_data.json().get('items', [])
        return self._normalize_order(data)

    def backfill_orders(self, since: datetime, until: datetime) -> Iterator[ChannelOrder]:
        params = {
            'from': since.isoformat(),
            'to': until.isoformat(),
            'status': 'Unshipped,Partially Shipped',
        }
        resp = self._request('GET', '/orders', params=params)
        resp.raise_for_status()
        orders = resp.json().get('orders', [])

        for order in orders:
            try:
                order_id = order.get('orderId', '')
                if order_id:
                    items_data = self._request('GET', f'/orders/{order_id}/items')
                    order['orderItems'] = items_data.json().get('items', [])
                yield self._normalize_order(order)
            except Exception as exc:
                logger.warning('Flipkart order normalization failed: %s', exc)

    def _normalize_order(self, order: dict) -> ChannelOrder:
        order_id = order.get('orderId', '')
        items = order.get('orderItems', [])

        line_items = []
        for item in items:
            li = item.get('orderItem', item)
            line_items.append(ChannelLineItem(
                channel_sku=li.get('sku', ''),
                name=li.get('title', li.get('name', '')),
                quantity=int(li.get('quantity', 1)),
                unit_price_paise=int(float(li.get('price', 0)) * 100),
            ))

        shipping = order.get('shippingAddress', {})
        placed_at = self._parse_ts(order.get('orderDate'))

        return ChannelOrder(
            channel_order_id=str(order_id),
            order_number=str(order.get('orderId', order_id)),
            placed_at=placed_at,
            customer=ChannelCustomer(
                channel_customer_id='',
                name=shipping.get('name', ''),
                email='',
                phone=shipping.get('phone', ''),
            ),
            line_items=line_items,
            shipping_address=ChannelAddress(
                name=shipping.get('name', ''),
                line1=shipping.get('addressLine1', ''),
                line2=shipping.get('addressLine2', ''),
                city=shipping.get('city', ''),
                state=shipping.get('state', ''),
                pincode=shipping.get('pincode', ''),
                country='IN',
                phone=shipping.get('phone', ''),
            ),
            billing_address=ChannelAddress(
                name=shipping.get('name', ''),
                line1=shipping.get('addressLine1', ''),
                city=shipping.get('city', ''),
                state=shipping.get('state', ''),
                pincode=shipping.get('pincode', ''),
                country='IN',
            ),
            payment_method=order.get('paymentType', 'unknown'),
            payment_status='paid',
            subtotal_paise=int(float(order.get('subTotal', 0)) * 100),
            shipping_paise=int(float(order.get('shippingCharge', 0)) * 100),
            tax_paise=int(float(order.get('totalTax', 0)) * 100),
            discount_paise=0,
            grand_total_paise=int(float(order.get('totalPrice', 0)) * 100),
            channel_fulfillment='SELLER_FULFILLED',
            raw_payload=order,
        )

    def _parse_ts(self, value) -> datetime:
        if isinstance(value, datetime):
            return value
        if isinstance(value, str):
            try:
                return datetime.fromisoformat(value.replace('Z', '+00:00'))
            except ValueError:
                pass
        return datetime.now(tz.utc)

    # ------------------------------------------------------------------
    # Inventory
    # ------------------------------------------------------------------

    def push_inventory(self, updates: List[ChannelInventoryUpdate]) -> PushResult:
        errors = []
        for update in updates:
            try:
                payload = {'sku': update.channel_sku, 'quantity': max(0, update.available_qty)}
                resp = self._request('POST', '/inventory/update', json=payload)
                if resp.status_code not in (200, 201):
                    errors.append(f"{update.channel_sku}: HTTP {resp.status_code}")
            except Exception as exc:
                errors.append(f"{update.channel_sku}: {exc}")
        if errors:
            return PushResult(success=False, error='; '.join(errors))
        return PushResult(success=True)

    # ------------------------------------------------------------------
    # Fulfillment
    # ------------------------------------------------------------------

    def push_fulfillment(self, fulfillment: ChannelFulfillment) -> PushResult:
        """Push AWB/tracking to Flipkart."""
        try:
            payload = {
                'orderId': fulfillment.channel_order_id,
                'trackingNumber': fulfillment.awb,
                'carrierName': fulfillment.carrier,
            }
            resp = self._request('POST', '/shipments/create', json=payload)
            if resp.status_code in (200, 201):
                return PushResult(success=True)
            return PushResult(success=False, error=f'HTTP {resp.status_code}: {resp.text[:200]}')
        except Exception as exc:
            return PushResult(success=False, error=str(exc)[:200])

    # ------------------------------------------------------------------
    # Not supported
    # ------------------------------------------------------------------

    def push_refund(self, refund: ChannelRefund) -> PushResult:
        return PushResult(success=False, error='Flipkart refund push not supported')

    def push_price(self, updates: List[ChannelPriceUpdate]) -> PushResult:
        return PushResult(success=False, error='Flipkart price push not supported')

    def cancel_order(self, channel_order_id: str, reason: str) -> PushResult:
        return PushResult(success=False, error='Flipkart cancel not supported')

    def push_products(self, products: List[ChannelProductPayload]) -> List[PushResult]:
        return [PushResult(success=False, error='Flipkart product push not supported') for _ in products]

    def fetch_products(self, limit: int = 50, offset: int = 0) -> List[ChannelProductPayload]:
        return []

    # ------------------------------------------------------------------
    # Health
    # ------------------------------------------------------------------

    def health_check(self) -> HealthStatus:
        if not all([self.client_id, self.client_secret, self.refresh_token]):
            return HealthStatus(healthy=False, error='OAuth credentials incomplete')
        start = datetime.now()
        try:
            token = self._get_valid_token()
            if not token:
                return HealthStatus(healthy=False, error='Unable to obtain access token')
            resp = self._request('GET', '/orders', params={'limit': 1})
            latency_ms = int((datetime.now() - start).total_seconds() * 1000)
            if resp.status_code in (200, 401):
                return HealthStatus(healthy=True, latency_ms=latency_ms, checked_at=datetime.now(tz.utc))
            return HealthStatus(healthy=False, latency_ms=latency_ms, error=f'HTTP {resp.status_code}', checked_at=datetime.now(tz.utc))
        except requests.exceptions.Timeout:
            latency_ms = int((datetime.now() - start).total_seconds() * 1000)
            return HealthStatus(healthy=False, latency_ms=latency_ms, error='Request timeout', checked_at=datetime.now(tz.utc))
        except Exception as e:
            latency_ms = int((datetime.now() - start).total_seconds() * 1000)
            return HealthStatus(healthy=False, latency_ms=latency_ms, error=str(e)[:200], checked_at=datetime.now(tz.utc))
