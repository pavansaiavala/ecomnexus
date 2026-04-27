"""
Wix Stores API adapter.

API Base: https://www.wixapis.com
Auth: OAuth 2.0 (access token)
Rate limit: 100 req/min (free tier)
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

WIX_API_BASE = 'https://www.wixapis.com'
REQUEST_TIMEOUT = 30


class WixAdapter(AbstractChannelAdapter):
    """Wix Stores adapter."""

    channel_code = 'WIX'
    supports_webhooks = True
    supports_inventory_push = True
    supports_price_push = False
    supports_fulfillment_push = True
    supports_refund_push = False
    supports_product_push = True
    rate_limit_per_minute = 100

    def __init__(self, connection):
        super().__init__(connection)
        creds = decrypt_credentials(connection.credentials)
        self.access_token = creds.get('access_token', '')
        self.site_id = creds.get('site_id', '')

    def _headers(self) -> dict:
        return {
            'Authorization': f'Bearer {self.access_token}',
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        }

    def _request(self, method: str, path: str, **kwargs):
        url = f'{WIX_API_BASE}{path}'
        return requests.request(method, url, headers=self._headers(), timeout=REQUEST_TIMEOUT, **kwargs)

    # ------------------------------------------------------------------
    # Webhooks
    # ------------------------------------------------------------------

    def verify_webhook(self, headers: dict, body: bytes) -> bool:
        """Verify Wix webhook signature if secret configured."""
        secret = self.connection.webhook_secret or ''
        if not secret:
            return True
        signature = headers.get('x-wix-signature', '')
        return self._hmac_verify(secret, body, signature)

    def parse_order_webhook(self, payload: dict) -> ChannelOrder:
        order = payload.get('data', payload)
        return self._normalize_order(order)

    def parse_return_webhook(self, payload: dict) -> ChannelReturn:
        return ChannelReturn(
            channel_return_id='',
            channel_order_id='',
            reason='',
            line_items=[],
            initiated_at=datetime.now(tz.utc),
            status='initiated',
            raw_payload=payload,
        )

    def register_webhooks(self, callback_url: str) -> List[WebhookRegistration]:
        """Register Wix webhooks for orders and inventory."""
        try:
            events = ['orders/create', 'orders/update', 'orders/paid']
            registered = []
            for event in events:
                payload = {
                    'webhook': {
                        'event': event,
                        'endpointUrl': callback_url,
                    }
                }
                resp = self._request('POST', '/wix-events/v1/webhooks', json=payload)
                if resp.status_code in (200, 201):
                    registered.append(WebhookRegistration(event_type=event, url=callback_url))
            return registered
        except Exception as exc:
            logger.warning('Wix webhook registration failed: %s', exc)
            return []

    # ------------------------------------------------------------------
    # Orders
    # ------------------------------------------------------------------

    def fetch_order(self, channel_order_id: str) -> ChannelOrder:
        resp = self._request('GET', f'/stores/v1/orders/{channel_order_id}')
        resp.raise_for_status()
        return self._normalize_order(resp.json())

    def backfill_orders(self, since: datetime, until: datetime) -> Iterator[ChannelOrder]:
        path = '/stores/v1/orders/query'
        payload = {
            'query': {
                'filter': {
                    'createdDate': {
                        '$gte': since.isoformat(),
                        '$lt': until.isoformat(),
                    }
                },
                'paging': {'limit': 100},
                'sort': [{'createdDate': 'DESC'}],
            }
        }
        cursor = None
        while True:
            if cursor:
                payload['query']['paging']['cursor'] = cursor
            resp = self._request('POST', path, json=payload)
            resp.raise_for_status()
            data = resp.json()
            orders = data.get('orders', [])
            for order in orders:
                try:
                    yield self._normalize_order(order)
                except Exception as exc:
                    logger.warning('Wix order normalization failed: %s', exc)
            cursor = data.get('metadata', {}).get('cursors', {}).get('next')
            if not cursor or len(orders) < 100:
                break

    def _normalize_order(self, order: dict) -> ChannelOrder:
        buyer = order.get('buyer', {})
        shipping_info = order.get('shippingInfo', {})
        shipment = shipping_info.get('shipmentDetails', {})
        address = shipment.get('address', {})
        full_address = address.get('fullAddress', {})
        street = full_address.get('streetAddress', {})
        totals = order.get('totals', {})

        line_items = []
        for li in order.get('lineItems', []):
            catalog = li.get('catalogReference', {})
            line_items.append(ChannelLineItem(
                channel_sku=catalog.get('catalogItemId', ''),
                name=li.get('name', ''),
                quantity=li.get('quantity', 1),
                unit_price_paise=int(float(li.get('price', {}).get('amount', '0')) * 100),
            ))

        return ChannelOrder(
            channel_order_id=str(order.get('id', '')),
            order_number=str(order.get('number', '')),
            placed_at=self._parse_ts(order.get('createdDate')),
            customer=ChannelCustomer(
                channel_customer_id=str(buyer.get('id', '')),
                name=f"{buyer.get('firstName', '')} {buyer.get('lastName', '')}".strip(),
                email=buyer.get('email', ''),
                phone=buyer.get('phone', shipment.get('phone', '')),
            ),
            line_items=line_items,
            shipping_address=ChannelAddress(
                name=f"{shipment.get('firstName', '')} {shipment.get('lastName', '')}".strip(),
                line1=street.get('number', ''),
                line2=street.get('name', ''),
                city=full_address.get('city', ''),
                state=full_address.get('subdivision', ''),
                pincode=full_address.get('postalCode', ''),
                country=full_address.get('countryCode', 'IN'),
                phone=shipment.get('phone', ''),
            ),
            billing_address=ChannelAddress(
                name=f"{shipment.get('firstName', '')} {shipment.get('lastName', '')}".strip(),
                line1=street.get('number', ''),
                line2=street.get('name', ''),
                city=full_address.get('city', ''),
                state=full_address.get('subdivision', ''),
                pincode=full_address.get('postalCode', ''),
                country=full_address.get('countryCode', 'IN'),
            ),
            payment_method=order.get('paymentMethod', 'unknown'),
            payment_status='paid' if order.get('paymentStatus') == 'PAID' else 'pending',
            subtotal_paise=int(float(totals.get('subtotal', {}).get('amount', '0')) * 100),
            shipping_paise=int(float(totals.get('shipping', {}).get('amount', '0')) * 100),
            tax_paise=int(float(totals.get('tax', {}).get('amount', '0')) * 100),
            discount_paise=int(float(totals.get('discount', {}).get('amount', '0')) * 100),
            grand_total_paise=int(float(totals.get('total', {}).get('amount', '0')) * 100),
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
                path = f'/stores/v1/inventoryItems/{update.channel_sku}'
                payload = {
                    'inventoryItem': {
                        'quantity': max(0, update.available_qty),
                        'trackQuantity': True,
                    }
                }
                resp = self._request('PATCH', path, json=payload)
                if resp.status_code not in (200, 204):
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
            path = f'/stores/v1/orders/{fulfillment.channel_order_id}/fulfillments'
            payload = {
                'fulfillment': {
                    'trackingInfo': {
                        'trackingNumber': fulfillment.awb,
                        'shippingProvider': fulfillment.carrier,
                    },
                    'lineItems': [
                        {'id': li.channel_sku, 'quantity': li.quantity}
                        for li in fulfillment.line_items
                    ],
                }
            }
            resp = self._request('POST', path, json=payload)
            if resp.status_code in (200, 201):
                return PushResult(success=True)
            return PushResult(success=False, error=f'HTTP {resp.status_code}: {resp.text[:200]}')
        except Exception as exc:
            return PushResult(success=False, error=str(exc)[:200])

    # ------------------------------------------------------------------
    # Products
    # ------------------------------------------------------------------

    def push_products(self, products: List[ChannelProductPayload]) -> List[PushResult]:
        results = []
        for product in products:
            try:
                path = '/stores/v1/products'
                payload = {
                    'product': {
                        'name': product.name,
                        'description': product.description,
                        'priceData': {
                            'price': float(product.price_paise) / 100,
                        },
                        'sku': product.channel_sku,
                    }
                }
                resp = self._request('POST', path, json=payload)
                if resp.status_code in (200, 201):
                    results.append(PushResult(success=True, channel_listing_id=resp.json().get('product', {}).get('id')))
                else:
                    results.append(PushResult(success=False, error=f'HTTP {resp.status_code}'))
            except Exception as exc:
                results.append(PushResult(success=False, error=str(exc)[:200]))
        return results

    def fetch_products(self, limit: int = 50, offset: int = 0) -> List[ChannelProductPayload]:
        try:
            path = '/stores/v1/products/query'
            payload = {'query': {'paging': {'limit': limit, 'offset': offset}}}
            resp = self._request('POST', path, json=payload)
            resp.raise_for_status()
            products = resp.json().get('products', [])
            return [
                ChannelProductPayload(
                    channel_sku=p.get('sku', ''),
                    name=p.get('name', ''),
                    description=p.get('description', ''),
                    price_paise=int(float(p.get('priceData', {}).get('price', 0)) * 100),
                    images=[img.get('url', '') for img in p.get('media', {}).get('items', [])],
                )
                for p in products
            ]
        except Exception:
            return []

    # ------------------------------------------------------------------
    # Not supported
    # ------------------------------------------------------------------

    def push_refund(self, refund: ChannelRefund) -> PushResult:
        return PushResult(success=False, error='Wix refund push not supported')

    def push_price(self, updates: List[ChannelPriceUpdate]) -> PushResult:
        return PushResult(success=False, error='Wix price push not supported')

    def cancel_order(self, channel_order_id: str, reason: str) -> PushResult:
        return PushResult(success=False, error='Wix cancel not supported')

    # ------------------------------------------------------------------
    # Health
    # ------------------------------------------------------------------

    def health_check(self) -> HealthStatus:
        if not self.access_token:
            return HealthStatus(healthy=False, error='Access token not configured')
        start = datetime.now()
        try:
            resp = self._request('POST', '/stores/v1/products/query', json={'query': {'paging': {'limit': 1}}})
            latency_ms = int((datetime.now() - start).total_seconds() * 1000)
            if resp.status_code == 200:
                return HealthStatus(healthy=True, latency_ms=latency_ms, checked_at=datetime.now(tz.utc))
            elif resp.status_code in (401, 403):
                return HealthStatus(healthy=False, latency_ms=latency_ms, error='Authentication failed', checked_at=datetime.now(tz.utc))
            return HealthStatus(healthy=False, latency_ms=latency_ms, error=f'HTTP {resp.status_code}', checked_at=datetime.now(tz.utc))
        except requests.exceptions.Timeout:
            latency_ms = int((datetime.now() - start).total_seconds() * 1000)
            return HealthStatus(healthy=False, latency_ms=latency_ms, error='Request timeout', checked_at=datetime.now(tz.utc))
        except Exception as e:
            latency_ms = int((datetime.now() - start).total_seconds() * 1000)
            return HealthStatus(healthy=False, latency_ms=latency_ms, error=str(e)[:200], checked_at=datetime.now(tz.utc))
