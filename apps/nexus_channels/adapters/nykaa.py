"""
Nykaa Seller Hub API adapter.
Base URL: https://seller.nykaa.com/api/v2
Auth: Bearer token. Credentials keys: access_token, seller_id
"""
from __future__ import annotations

import logging
import time
from datetime import datetime
from typing import Iterator, List

import requests

from .base import (
    AbstractChannelAdapter,
    ChannelAddress,
    ChannelCustomer,
    ChannelFulfillment,
    ChannelInventoryUpdate,
    ChannelLineItem,
    ChannelOrder,
    ChannelPriceUpdate,
    ChannelRefund,
    ChannelReturn,
    HealthStatus,
    PushResult,
    WebhookRegistration,
)

logger = logging.getLogger(__name__)

BASE_URL = 'https://seller.nykaa.com/api/v2'


class NykaaAdapter(AbstractChannelAdapter):
    channel_code = 'NYKAA'
    supports_webhooks = True
    supports_inventory_push = True
    supports_price_push = False
    supports_fulfillment_push = True
    supports_refund_push = True
    rate_limit_per_minute = 60

    def _creds(self) -> dict:
        return self.connection.credentials

    def _headers(self) -> dict:
        return {
            'Authorization': f'Bearer {self._creds()["access_token"]}',
            'Content-Type': 'application/json',
        }

    def _seller_id(self) -> str:
        return self._creds()['seller_id']

    # === Inbound ===

    def verify_webhook(self, headers: dict, body: bytes) -> bool:
        secret = self.connection.webhook_secret
        incoming = headers.get('X-Nykaa-Secret', '')
        return bool(secret and incoming == secret)

    def parse_order_webhook(self, payload: dict) -> ChannelOrder:
        return self._normalise_order(payload)

    def parse_return_webhook(self, payload: dict) -> ChannelReturn:
        return self._normalise_return(payload)

    def fetch_order(self, channel_order_id: str) -> ChannelOrder:
        url = f'{BASE_URL}/orders/{channel_order_id}'
        try:
            resp = requests.get(url, headers=self._headers(), timeout=15)
            resp.raise_for_status()
            return self._normalise_order(resp.json())
        except requests.RequestException as exc:
            logger.error('Nykaa fetch_order failed: %s', exc)
            raise

    def backfill_orders(self, since: datetime, until: datetime) -> Iterator[ChannelOrder]:
        params = {'status': 'pending', 'dateFrom': since.isoformat(), 'dateTo': until.isoformat()}
        try:
            resp = requests.get(
                f'{BASE_URL}/orders', headers=self._headers(), params=params, timeout=30
            )
            resp.raise_for_status()
            for raw in resp.json().get('orders', []):
                yield self._normalise_order(raw)
        except requests.RequestException as exc:
            logger.error('Nykaa backfill_orders failed: %s', exc)

    # === Outbound ===

    def push_inventory(self, updates: List[ChannelInventoryUpdate]) -> PushResult:
        errors = []
        for u in updates:
            try:
                resp = requests.put(
                    f'{BASE_URL}/inventory/{u.channel_sku}',
                    headers=self._headers(),
                    json={'quantity': u.available_qty},
                    timeout=15,
                )
                if not resp.ok:
                    errors.append(f'{u.channel_sku}:{resp.status_code}')
            except requests.RequestException as exc:
                logger.error('Nykaa push_inventory [%s] failed: %s', u.channel_sku, exc)
                errors.append(f'{u.channel_sku}:{exc}')
        return PushResult(success=not errors, error='; '.join(errors) if errors else None)

    def push_fulfillment(self, fulfillment: ChannelFulfillment) -> PushResult:
        url = f'{BASE_URL}/orders/{fulfillment.channel_order_id}/ship'
        body = {'trackingId': fulfillment.awb, 'courierName': fulfillment.carrier}
        try:
            resp = requests.post(url, headers=self._headers(), json=body, timeout=15)
            return PushResult(
                success=resp.ok,
                response_status=resp.status_code,
                response_body=resp.json() if resp.content else {},
            )
        except requests.RequestException as exc:
            logger.error('Nykaa push_fulfillment failed: %s', exc)
            return PushResult(success=False, error=str(exc))

    def push_refund(self, refund: ChannelRefund) -> PushResult:
        url = f'{BASE_URL}/orders/{refund.channel_order_id}/refund'
        body = {'amount': refund.amount_paise / 100, 'reason': refund.reason}
        try:
            resp = requests.post(url, headers=self._headers(), json=body, timeout=15)
            return PushResult(
                success=resp.ok,
                response_status=resp.status_code,
                response_body=resp.json() if resp.content else {},
            )
        except requests.RequestException as exc:
            logger.error('Nykaa push_refund failed: %s', exc)
            return PushResult(success=False, error=str(exc))

    def push_price(self, updates: List[ChannelPriceUpdate]) -> PushResult:
        logger.warning('Nykaa does not support price push via API')
        return PushResult(success=False, error='not_supported')

    def cancel_order(self, channel_order_id: str, reason: str) -> PushResult:
        url = f'{BASE_URL}/orders/{channel_order_id}/cancel'
        try:
            resp = requests.post(url, headers=self._headers(), json={'reason': reason}, timeout=15)
            return PushResult(
                success=resp.ok,
                response_status=resp.status_code,
                response_body=resp.json() if resp.content else {},
            )
        except requests.RequestException as exc:
            logger.error('Nykaa cancel_order failed: %s', exc)
            return PushResult(success=False, error=str(exc))

    # === Metadata ===

    def health_check(self) -> HealthStatus:
        start = time.monotonic()
        try:
            resp = requests.get(f'{BASE_URL}/health', headers=self._headers(), timeout=10)
            latency = int((time.monotonic() - start) * 1000)
            return HealthStatus(healthy=resp.ok, latency_ms=latency, checked_at=datetime.utcnow())
        except requests.RequestException as exc:
            return HealthStatus(healthy=False, error=str(exc), checked_at=datetime.utcnow())

    def register_webhooks(self, callback_url: str) -> List[WebhookRegistration]:
        events = ['ORDER_PLACED', 'ORDER_CANCELLED', 'RETURN_INITIATED']
        registered = []
        for event in events:
            try:
                resp = requests.post(
                    f'{BASE_URL}/webhooks',
                    headers=self._headers(),
                    json={'event': event, 'url': callback_url},
                    timeout=15,
                )
                if resp.ok:
                    registered.append(WebhookRegistration(event_type=event, url=callback_url))
            except requests.RequestException as exc:
                logger.error('Nykaa register_webhooks [%s] failed: %s', event, exc)
        return registered

    # === Normalisation helpers ===

    def _normalise_order(self, raw: dict) -> ChannelOrder:
        sa = raw.get('shippingAddress', {})
        ba = raw.get('billingAddress', sa)
        items = [
            ChannelLineItem(
                channel_sku=li.get('sku', ''),
                name=li.get('productName', ''),
                quantity=li.get('quantity', 1),
                unit_price_paise=int(li.get('price', 0) * 100),
            )
            for li in raw.get('items', [])
        ]
        placed_str = raw.get('createdAt', '')
        try:
            placed_at = datetime.fromisoformat(placed_str)
        except (ValueError, TypeError):
            placed_at = datetime.utcnow()
        return ChannelOrder(
            channel_order_id=str(raw.get('orderId', '')),
            order_number=str(raw.get('orderNumber', raw.get('orderId', ''))),
            placed_at=placed_at,
            customer=ChannelCustomer(
                channel_customer_id=str(raw.get('customerId', '')),
                name=sa.get('name', ''),
                phone=sa.get('phone', ''),
                email=raw.get('customerEmail', ''),
            ),
            line_items=items,
            shipping_address=ChannelAddress(
                name=sa.get('name', ''),
                line1=sa.get('line1', ''),
                city=sa.get('city', ''),
                state=sa.get('state', ''),
                pincode=str(sa.get('pincode', '')),
                line2=sa.get('line2', ''),
                phone=sa.get('phone', ''),
            ),
            billing_address=ChannelAddress(
                name=ba.get('name', ''),
                line1=ba.get('line1', ''),
                city=ba.get('city', ''),
                state=ba.get('state', ''),
                pincode=str(ba.get('pincode', '')),
            ),
            payment_method=raw.get('paymentMethod', ''),
            payment_status=raw.get('paymentStatus', ''),
            subtotal_paise=int(raw.get('subtotal', 0) * 100),
            shipping_paise=int(raw.get('shippingCharge', 0) * 100),
            tax_paise=int(raw.get('tax', 0) * 100),
            discount_paise=int(raw.get('discount', 0) * 100),
            grand_total_paise=int(raw.get('grandTotal', 0) * 100),
            channel_fulfillment='SELLER_FULFILLED',
            raw_payload=raw,
        )

    def _normalise_return(self, raw: dict) -> ChannelReturn:
        items = [
            ChannelLineItem(
                channel_sku=li.get('sku', ''),
                name=li.get('productName', ''),
                quantity=li.get('quantity', 1),
                unit_price_paise=int(li.get('price', 0) * 100),
            )
            for li in raw.get('items', [])
        ]
        initiated_str = raw.get('createdAt', '')
        try:
            initiated_at = datetime.fromisoformat(initiated_str)
        except (ValueError, TypeError):
            initiated_at = datetime.utcnow()
        return ChannelReturn(
            channel_return_id=str(raw.get('returnId', '')),
            channel_order_id=str(raw.get('orderId', '')),
            reason=raw.get('reason', ''),
            line_items=items,
            initiated_at=initiated_at,
            status=raw.get('status', ''),
            raw_payload=raw,
        )
