"""
Hostinger eCommerce API adapter.

API Base: https://api.hostinger.com/v2
Auth: Bearer token (API Key)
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

HOSTINGER_API_BASE = 'https://api.hostinger.com/v2'
REQUEST_TIMEOUT = 30


class HostingerAdapter(AbstractChannelAdapter):
    """Hostinger eCommerce adapter."""

    channel_code = 'HOSTINGER'
    supports_webhooks = False
    supports_inventory_push = True
    supports_price_push = False
    supports_fulfillment_push = False
    supports_refund_push = False
    supports_product_push = False
    rate_limit_per_minute = 60

    def __init__(self, connection):
        super().__init__(connection)
        creds = decrypt_credentials(connection.credentials)
        self.api_key = creds.get('api_key', '')
        self.site_id = creds.get('site_id', '')

    def _headers(self) -> dict:
        return {
            'Authorization': f'Bearer {self.api_key}',
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        }

    def _request(self, method: str, path: str, **kwargs):
        url = f'{HOSTINGER_API_BASE}{path}'
        return requests.request(method, url, headers=self._headers(), timeout=REQUEST_TIMEOUT, **kwargs)

    def _site_path(self, path: str) -> str:
        return path.replace('{site_id}', self.site_id)

    # ------------------------------------------------------------------
    # Webhooks (not supported)
    # ------------------------------------------------------------------

    def verify_webhook(self, headers: dict, body: bytes) -> bool:
        return False

    def parse_order_webhook(self, payload: dict) -> ChannelOrder:
        raise NotImplementedError('Hostinger does not support inbound webhooks')

    def parse_return_webhook(self, payload: dict) -> ChannelReturn:
        raise NotImplementedError('Hostinger does not support inbound webhooks')

    def register_webhooks(self, callback_url: str) -> List[WebhookRegistration]:
        return []

    # ------------------------------------------------------------------
    # Orders
    # ------------------------------------------------------------------

    def fetch_order(self, channel_order_id: str) -> ChannelOrder:
        resp = self._request('GET', self._site_path(f'/sites/{self.site_id}/orders/{channel_order_id}'))
        resp.raise_for_status()
        return self._normalize_order(resp.json())

    def backfill_orders(self, since: datetime, until: datetime) -> Iterator[ChannelOrder]:
        params = {
            'created_after': since.isoformat(),
            'created_before': until.isoformat(),
            'limit': 100,
            'offset': 0,
        }
        while True:
            resp = self._request('GET', self._site_path(f'/sites/{self.site_id}/orders'), params=params)
            resp.raise_for_status()
            data = resp.json()
            orders = data.get('orders', [])
            for order in orders:
                try:
                    yield self._normalize_order(order)
                except Exception as exc:
                    logger.warning('Hostinger order normalization failed: %s', exc)
            if len(orders) < 100:
                break
            params['offset'] += 100

    def _normalize_order(self, order: dict) -> ChannelOrder:
        customer = order.get('customer', {})
        shipping = order.get('shipping_address', {})
        items = order.get('items', [])

        line_items = []
        for item in items:
            line_items.append(ChannelLineItem(
                channel_sku=item.get('sku', item.get('product_id', '')),
                name=item.get('name', ''),
                quantity=int(item.get('quantity', 1)),
                unit_price_paise=int(float(item.get('price', '0')) * 100),
            ))

        return ChannelOrder(
            channel_order_id=str(order.get('id', '')),
            order_number=str(order.get('number', order.get('id', ''))),
            placed_at=self._parse_ts(order.get('created_at')),
            customer=ChannelCustomer(
                channel_customer_id='',
                name=customer.get('name', ''),
                email=customer.get('email', ''),
                phone=customer.get('phone', ''),
            ),
            line_items=line_items,
            shipping_address=ChannelAddress(
                name=shipping.get('name', ''),
                line1=shipping.get('line1', ''),
                line2=shipping.get('line2', ''),
                city=shipping.get('city', ''),
                state=shipping.get('state', ''),
                pincode=shipping.get('postal_code', ''),
                country=shipping.get('country', 'IN'),
                phone=shipping.get('phone', ''),
            ),
            billing_address=ChannelAddress(
                name=shipping.get('name', ''),
                line1=shipping.get('line1', ''),
                city=shipping.get('city', ''),
                state=shipping.get('state', ''),
                pincode=shipping.get('postal_code', ''),
                country=shipping.get('country', 'IN'),
            ),
            payment_method=order.get('payment_method', 'unknown'),
            payment_status='paid' if order.get('payment_status') == 'paid' else 'pending',
            subtotal_paise=int(float(order.get('subtotal', '0')) * 100),
            shipping_paise=int(float(order.get('shipping', '0')) * 100),
            tax_paise=0,
            discount_paise=0,
            grand_total_paise=int(float(order.get('total', '0')) * 100),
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
                    'item_id': update.channel_sku,
                    'quantity': max(0, update.available_qty),
                }
                resp = self._request('POST', self._site_path(f'/sites/{self.site_id}/inventory/update'), json=payload)
                if resp.status_code not in (200, 201):
                    errors.append(f"{update.channel_sku}: HTTP {resp.status_code}")
            except Exception as exc:
                errors.append(f"{update.channel_sku}: {exc}")
        if errors:
            return PushResult(success=False, error='; '.join(errors))
        return PushResult(success=True)

    # ------------------------------------------------------------------
    # Not supported
    # ------------------------------------------------------------------

    def push_fulfillment(self, fulfillment: ChannelFulfillment) -> PushResult:
        return PushResult(success=False, error='Hostinger fulfillment push not supported')

    def push_refund(self, refund: ChannelRefund) -> PushResult:
        return PushResult(success=False, error='Hostinger refund push not supported')

    def push_price(self, updates: List[ChannelPriceUpdate]) -> PushResult:
        return PushResult(success=False, error='Hostinger price push not supported')

    def cancel_order(self, channel_order_id: str, reason: str) -> PushResult:
        return PushResult(success=False, error='Hostinger cancel not supported')

    def push_products(self, products: List[ChannelProductPayload]) -> List[PushResult]:
        return [PushResult(success=False, error='Hostinger product push not supported') for _ in products]

    def fetch_products(self, limit: int = 50, offset: int = 0) -> List[ChannelProductPayload]:
        return []

    # ------------------------------------------------------------------
    # Health
    # ------------------------------------------------------------------

    def health_check(self) -> HealthStatus:
        if not self.api_key:
            return HealthStatus(healthy=False, error='API key not configured')
        if not self.site_id:
            return HealthStatus(healthy=False, error='Site ID not configured')
        start = datetime.now()
        try:
            resp = self._request('GET', self._site_path(f'/sites/{self.site_id}/orders'), params={'limit': 1})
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
