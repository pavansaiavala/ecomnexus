"""
JioMart Seller API adapter.
Base URL: https://seller.jiomart.com/api/v1
Auth: HMAC-SHA256 signature. Credentials keys: api_key, api_secret, seller_id
"""
from __future__ import annotations

import hashlib
import hmac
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

BASE_URL = 'https://seller.jiomart.com/api/v1'


class JioMartAdapter(AbstractChannelAdapter):
    channel_code = 'JIOMART'
    supports_webhooks = True
    supports_inventory_push = True
    supports_price_push = False
    supports_fulfillment_push = True
    supports_refund_push = False
    rate_limit_per_minute = 60

    def _creds(self) -> dict:
        return self.connection.credentials

    def _seller_id(self) -> str:
        return self._creds()['seller_id']

    def _sign(self, method: str, path: str) -> dict:
        ts = str(int(time.time()))
        msg = f'{method}\n{path}\n{ts}'
        sig = hmac.new(
            self._creds()['api_secret'].encode(),
            msg.encode(),
            hashlib.sha256,
        ).hexdigest()
        return {
            'X-Api-Key': self._creds()['api_key'],
            'X-Timestamp': ts,
            'X-Signature': sig,
            'Content-Type': 'application/json',
        }

    # === Inbound ===

    def verify_webhook(self, headers: dict, body: bytes) -> bool:
        secret = self.connection.webhook_secret
        incoming = headers.get('X-Jiomart-Signature', '')
        if not secret:
            return False
        expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, incoming)

    def parse_order_webhook(self, payload: dict) -> ChannelOrder:
        return self._normalise_order(payload)

    def parse_return_webhook(self, payload: dict) -> ChannelReturn:
        return self._normalise_return(payload)

    def fetch_order(self, channel_order_id: str) -> ChannelOrder:
        path = f'/orders/{channel_order_id}'
        try:
            resp = requests.get(
                f'{BASE_URL}{path}', headers=self._sign('GET', path), timeout=15
            )
            resp.raise_for_status()
            return self._normalise_order(resp.json())
        except requests.RequestException as exc:
            logger.error('JioMart fetch_order failed: %s', exc)
            raise

    def backfill_orders(self, since: datetime, until: datetime) -> Iterator[ChannelOrder]:
        path = '/orders'
        params = {
            'sellerId': self._seller_id(),
            'fromDate': since.isoformat(),
            'toDate': until.isoformat(),
        }
        try:
            resp = requests.get(
                f'{BASE_URL}{path}', headers=self._sign('GET', path), params=params, timeout=30
            )
            resp.raise_for_status()
            for raw in resp.json().get('orders', []):
                yield self._normalise_order(raw)
        except requests.RequestException as exc:
            logger.error('JioMart backfill_orders failed: %s', exc)

    # === Outbound ===

    def push_inventory(self, updates: List[ChannelInventoryUpdate]) -> PushResult:
        path = '/inventory/update'
        payloads = [
            {'skuId': u.channel_sku, 'qty': u.available_qty, 'sellerId': self._seller_id()}
            for u in updates
        ]
        try:
            resp = requests.post(
                f'{BASE_URL}{path}',
                headers=self._sign('POST', path),
                json={'updates': payloads},
                timeout=15,
            )
            return PushResult(
                success=resp.ok,
                response_status=resp.status_code,
                response_body=resp.json() if resp.content else {},
            )
        except requests.RequestException as exc:
            logger.error('JioMart push_inventory failed: %s', exc)
            return PushResult(success=False, error=str(exc))

    def push_fulfillment(self, fulfillment: ChannelFulfillment) -> PushResult:
        path = f'/orders/{fulfillment.channel_order_id}/fulfil'
        body = {'awb': fulfillment.awb, 'courierName': fulfillment.carrier}
        try:
            resp = requests.post(
                f'{BASE_URL}{path}', headers=self._sign('POST', path), json=body, timeout=15
            )
            return PushResult(
                success=resp.ok,
                response_status=resp.status_code,
                response_body=resp.json() if resp.content else {},
            )
        except requests.RequestException as exc:
            logger.error('JioMart push_fulfillment failed: %s', exc)
            return PushResult(success=False, error=str(exc))

    def push_refund(self, refund: ChannelRefund) -> PushResult:
        logger.warning('JioMart does not support refund push via API')
        return PushResult(success=False, error='not_supported')

    def push_price(self, updates: List[ChannelPriceUpdate]) -> PushResult:
        logger.warning('JioMart does not support price push via API')
        return PushResult(success=False, error='not_supported')

    def cancel_order(self, channel_order_id: str, reason: str) -> PushResult:
        path = f'/orders/{channel_order_id}/cancel'
        try:
            resp = requests.post(
                f'{BASE_URL}{path}',
                headers=self._sign('POST', path),
                json={'reason': reason},
                timeout=15,
            )
            return PushResult(
                success=resp.ok,
                response_status=resp.status_code,
                response_body=resp.json() if resp.content else {},
            )
        except requests.RequestException as exc:
            logger.error('JioMart cancel_order failed: %s', exc)
            return PushResult(success=False, error=str(exc))

    # === Metadata ===

    def health_check(self) -> HealthStatus:
        path = '/health'
        start = time.monotonic()
        try:
            resp = requests.get(
                f'{BASE_URL}{path}', headers=self._sign('GET', path), timeout=10
            )
            latency = int((time.monotonic() - start) * 1000)
            return HealthStatus(healthy=resp.ok, latency_ms=latency, checked_at=datetime.utcnow())
        except requests.RequestException as exc:
            return HealthStatus(healthy=False, error=str(exc), checked_at=datetime.utcnow())

    def register_webhooks(self, callback_url: str) -> List[WebhookRegistration]:
        path = '/webhooks/register'
        events = ['ORDER_PLACED', 'ORDER_CANCELLED', 'RETURN_INITIATED']
        registered = []
        for event in events:
            try:
                resp = requests.post(
                    f'{BASE_URL}{path}',
                    headers=self._sign('POST', path),
                    json={'event': event, 'callbackUrl': callback_url},
                    timeout=15,
                )
                if resp.ok:
                    registered.append(WebhookRegistration(event_type=event, url=callback_url))
            except requests.RequestException as exc:
                logger.error('JioMart register_webhooks [%s] failed: %s', event, exc)
        return registered

    # === Normalisation helpers ===

    def _normalise_order(self, raw: dict) -> ChannelOrder:
        sa = raw.get('shippingAddress', {})
        ba = raw.get('billingAddress', sa)
        items = [
            ChannelLineItem(
                channel_sku=li.get('skuId', ''),
                name=li.get('itemName', ''),
                quantity=li.get('qty', 1),
                unit_price_paise=int(li.get('unitPrice', 0) * 100),
            )
            for li in raw.get('items', [])
        ]
        placed_str = raw.get('orderDate', '')
        try:
            placed_at = datetime.fromisoformat(placed_str)
        except (ValueError, TypeError):
            placed_at = datetime.utcnow()
        return ChannelOrder(
            channel_order_id=str(raw.get('orderId', '')),
            order_number=str(raw.get('orderNo', raw.get('orderId', ''))),
            placed_at=placed_at,
            customer=ChannelCustomer(
                channel_customer_id=str(raw.get('customerId', '')),
                name=sa.get('name', ''),
                phone=sa.get('mobile', ''),
                email=raw.get('customerEmail', ''),
            ),
            line_items=items,
            shipping_address=ChannelAddress(
                name=sa.get('name', ''),
                line1=sa.get('address', ''),
                city=sa.get('city', ''),
                state=sa.get('state', ''),
                pincode=str(sa.get('pincode', '')),
                phone=sa.get('mobile', ''),
            ),
            billing_address=ChannelAddress(
                name=ba.get('name', ''),
                line1=ba.get('address', ''),
                city=ba.get('city', ''),
                state=ba.get('state', ''),
                pincode=str(ba.get('pincode', '')),
            ),
            payment_method=raw.get('paymentMode', ''),
            payment_status=raw.get('paymentStatus', ''),
            subtotal_paise=int(raw.get('subTotal', 0) * 100),
            shipping_paise=int(raw.get('shippingCost', 0) * 100),
            tax_paise=int(raw.get('gst', 0) * 100),
            discount_paise=int(raw.get('discount', 0) * 100),
            grand_total_paise=int(raw.get('totalAmount', 0) * 100),
            channel_fulfillment='SELLER_FULFILLED',
            raw_payload=raw,
        )

    def _normalise_return(self, raw: dict) -> ChannelReturn:
        items = [
            ChannelLineItem(
                channel_sku=li.get('skuId', ''),
                name=li.get('itemName', ''),
                quantity=li.get('qty', 1),
                unit_price_paise=int(li.get('unitPrice', 0) * 100),
            )
            for li in raw.get('items', [])
        ]
        initiated_str = raw.get('returnDate', '')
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
