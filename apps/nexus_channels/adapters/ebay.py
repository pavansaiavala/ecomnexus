"""
eBay Marketplace API adapter.

API Base: https://api.ebay.com/sell/inventory/v1
Auth: OAuth 2.0 client_credentials (application access)
Rate limit: 60 req/min
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone as tz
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

EBAY_API_BASE = 'https://api.ebay.com/sell'
EBAY_OAUTH_URL = 'https://api.ebay.com/identity/v1/oauth2/token'
REQUEST_TIMEOUT = 20


class EbayAdapter(AbstractChannelAdapter):
    """eBay marketplace adapter."""

    channel_code = 'EBAY'
    supports_webhooks = False
    supports_inventory_push = True
    supports_price_push = True
    supports_fulfillment_push = True
    supports_refund_push = False
    supports_product_push = False
    rate_limit_per_minute = 60

    def __init__(self, connection):
        super().__init__(connection)
        creds = decrypt_credentials(connection.credentials)
        self.client_id = creds.get('client_id', '')
        self.client_secret = creds.get('client_secret', '')
        self.sandbox_mode = creds.get('sandbox_mode', False)
        self._access_token = ''

    def _get_token(self) -> str:
        if self._access_token:
            return self._access_token
        try:
            import base64
            credentials = base64.b64encode(f'{self.client_id}:{self.client_secret}'.encode()).decode()
            resp = requests.post(
                EBAY_OAUTH_URL,
                headers={
                    'Authorization': f'Basic {credentials}',
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
                data='grant_type=client_credentials&scope=https://api.ebay.com/oauth/api_scope/sell.inventory',
                timeout=15,
            )
            resp.raise_for_status()
            data = resp.json()
            self._access_token = data.get('access_token', '')
            return self._access_token
        except Exception as exc:
            logger.error('eBay token fetch failed: %s', exc)
            return ''

    def _headers(self) -> dict:
        return {
            'Authorization': f'Bearer {self._get_token()}',
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        }

    def _request(self, method: str, endpoint: str, **kwargs):
        url = f'{EBAY_API_BASE}{endpoint}'
        return requests.request(method, url, headers=self._headers(), timeout=REQUEST_TIMEOUT, **kwargs)

    # ------------------------------------------------------------------
    # Webhooks (not supported)
    # ------------------------------------------------------------------

    def verify_webhook(self, headers: dict, body: bytes) -> bool:
        return False

    def parse_order_webhook(self, payload: dict) -> ChannelOrder:
        raise NotImplementedError('eBay does not support inbound webhooks')

    def parse_return_webhook(self, payload: dict) -> ChannelReturn:
        raise NotImplementedError('eBay does not support inbound webhooks')

    def register_webhooks(self, callback_url: str) -> List[WebhookRegistration]:
        return []

    # ------------------------------------------------------------------
    # Orders
    # ------------------------------------------------------------------

    def fetch_order(self, channel_order_id: str) -> ChannelOrder:
        resp = self._request('GET', f'/fulfillment/v1/order/{channel_order_id}')
        resp.raise_for_status()
        return self._normalize_order(resp.json())

    def backfill_orders(self, since: datetime, until: datetime) -> Iterator[ChannelOrder]:
        params = {
            'filter': f'orderFulfillmentStatus:{{NOT_STARTED|IN_PROGRESS}}',
            'limit': 200,
            'offset': 0,
        }
        while True:
            resp = self._request('GET', '/fulfillment/v1/order', params=params)
            resp.raise_for_status()
            data = resp.json()
            orders = data.get('orders', [])
            for order in orders:
                try:
                    yield self._normalize_order(order)
                except Exception as exc:
                    logger.warning('eBay order normalization failed: %s', exc)
            if len(orders) < 200:
                break
            params['offset'] += 200

    def _normalize_order(self, order: dict) -> ChannelOrder:
        order_id = order.get('orderId', '')
        line_items = []
        for item in order.get('lineItems', []):
            line_items.append(ChannelLineItem(
                channel_sku=item.get('sku', ''),
                name=item.get('title', ''),
                quantity=int(item.get('quantity', 1)),
                unit_price_paise=int(float(item.get('lineItemCost', {}).get('value', 0)) * 100),
            ))

        shipping = order.get('fulfillmentStartInstructions', [{}])[0].get('shippingStep', {}).get('shipTo', {})
        placed_at = self._parse_ts(order.get('creationDate'))

        return ChannelOrder(
            channel_order_id=str(order_id),
            order_number=str(order.get('orderId', order_id)),
            placed_at=placed_at,
            customer=ChannelCustomer(
                channel_customer_id='',
                name=shipping.get('fullName', ''),
                email='',
                phone='',
            ),
            line_items=line_items,
            shipping_address=ChannelAddress(
                name=shipping.get('fullName', ''),
                line1=shipping.get('contactAddress', {}).get('addressLine1', ''),
                line2=shipping.get('contactAddress', {}).get('addressLine2', ''),
                city=shipping.get('contactAddress', {}).get('city', ''),
                state=shipping.get('contactAddress', {}).get('stateOrProvince', ''),
                pincode=shipping.get('contactAddress', {}).get('postalCode', ''),
                country=shipping.get('contactAddress', {}).get('countryCode', 'IN'),
            ),
            billing_address=ChannelAddress(
                name=shipping.get('fullName', ''),
                line1=shipping.get('contactAddress', {}).get('addressLine1', ''),
                city=shipping.get('contactAddress', {}).get('city', ''),
                state=shipping.get('contactAddress', {}).get('stateOrProvince', ''),
                pincode=shipping.get('contactAddress', {}).get('postalCode', ''),
                country=shipping.get('contactAddress', {}).get('countryCode', 'IN'),
            ),
            payment_method=order.get('paymentSummary', {}).get('totalDueSeller', {}).get('currency', 'unknown'),
            payment_status='paid',
            subtotal_paise=int(float(order.get('pricingSummary', {}).get('subtotal', {}).get('value', 0)) * 100),
            shipping_paise=int(float(order.get('pricingSummary', {}).get('deliveryCost', {}).get('value', 0)) * 100),
            tax_paise=0,
            discount_paise=0,
            grand_total_paise=int(float(order.get('pricingSummary', {}).get('total', {}).get('value', 0)) * 100),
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
                payload = {
                    'sku': update.channel_sku,
                    'availability': {'shipToLocationAvailability': {'quantity': max(0, update.available_qty)}},
                }
                resp = self._request('PUT', f'/inventory/v1/inventory_item/{update.channel_sku}', json=payload)
                if resp.status_code not in (200, 201, 204):
                    errors.append(f"{update.channel_sku}: HTTP {resp.status_code}")
            except Exception as exc:
                errors.append(f"{update.channel_sku}: {exc}")
        if errors:
            return PushResult(success=False, error='; '.join(errors))
        return PushResult(success=True)

    # ------------------------------------------------------------------
    # Price
    # ------------------------------------------------------------------

    def push_price(self, updates: List[ChannelPriceUpdate]) -> PushResult:
        errors = []
        for update in updates:
            try:
                payload = {
                    'pricingSummary': {
                        'price': {'value': str(update.price_paise / 100), 'currency': 'INR'},
                    },
                }
                resp = self._request('PUT', f'/inventory/v1/inventory_item/{update.channel_sku}', json=payload)
                if resp.status_code not in (200, 201, 204):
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
        try:
            payload = {
                'lineItems': [{'lineItemId': li.channel_sku, 'quantity': li.quantity} for li in fulfillment.line_items],
                'shipmentTrackingNumber': fulfillment.awb,
                'shippingCarrierCode': fulfillment.carrier,
            }
            resp = self._request('POST', f'/fulfillment/v1/order/{fulfillment.channel_order_id}/shipping_fulfillment', json=payload)
            if resp.status_code in (200, 201):
                return PushResult(success=True)
            return PushResult(success=False, error=f'HTTP {resp.status_code}: {resp.text[:200]}')
        except Exception as exc:
            return PushResult(success=False, error=str(exc)[:200])

    # ------------------------------------------------------------------
    # Not supported
    # ------------------------------------------------------------------

    def push_refund(self, refund: ChannelRefund) -> PushResult:
        return PushResult(success=False, error='eBay refund push not supported')

    def cancel_order(self, channel_order_id: str, reason: str) -> PushResult:
        return PushResult(success=False, error='eBay cancel not supported')

    def push_products(self, products: List[ChannelProductPayload]) -> List[PushResult]:
        return [PushResult(success=False, error='eBay product push not supported') for _ in products]

    def fetch_products(self, limit: int = 50, offset: int = 0) -> List[ChannelProductPayload]:
        return []

    # ------------------------------------------------------------------
    # Health
    # ------------------------------------------------------------------

    def health_check(self) -> HealthStatus:
        if not all([self.client_id, self.client_secret]):
            return HealthStatus(healthy=False, error='OAuth credentials incomplete')
        start = datetime.now()
        try:
            token = self._get_token()
            if not token:
                return HealthStatus(healthy=False, error='Unable to obtain access token')
            resp = self._request('GET', '/inventory/v1/inventory_item?limit=1')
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
