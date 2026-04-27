"""
Meesho Supplier API adapter.
Base URL: https://supplier.meesho.com/api/v2
Auth: meesho-api-key header. Credentials keys: api_key, supplier_id
Note: Meesho uses subOrderNo instead of orderId — normalised to channel_order_id.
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

BASE_URL = 'https://supplier.meesho.com/api/v2'


class MeeshoAdapter(AbstractChannelAdapter):
    channel_code = 'MEESHO'
    supports_webhooks = True
    supports_inventory_push = True
    supports_price_push = False
    supports_fulfillment_push = True
    supports_refund_push = False
    rate_limit_per_minute = 60

    def _creds(self) -> dict:
        return self.connection.credentials

    def _headers(self) -> dict:
        return {
            'meesho-api-key': self._creds()['api_key'],
            'Content-Type': 'application/json',
        }

    def _supplier_id(self) -> str:
        return self._creds()['supplier_id']

    # === Inbound ===

    def verify_webhook(self, headers: dict, body: bytes) -> bool:
        secret = self.connection.webhook_secret
        incoming = headers.get('X-Meesho-Secret', '')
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
            logger.error('Meesho fetch_order failed: %s', exc)
            raise

    def backfill_orders(self, since: datetime, until: datetime) -> Iterator[ChannelOrder]:
        params = {
            'supplierId': self._supplier_id(),
            'fromDate': since.isoformat(),
            'toDate': until.isoformat(),
        }
        try:
            resp = requests.get(
                f'{BASE_URL}/orders', headers=self._headers(), params=params, timeout=30
            )
            resp.raise_for_status()
            for raw in resp.json().get('subOrders', []):
                yield self._normalise_order(raw)
        except requests.RequestException as exc:
            logger.error('Meesho backfill_orders failed: %s', exc)

    # === Outbound ===

    def push_inventory(self, updates: List[ChannelInventoryUpdate]) -> PushResult:
        payloads = [
            {'sku': u.channel_sku, 'inventory': u.available_qty}
            for u in updates
        ]
        try:
            resp = requests.post(
                f'{BASE_URL}/inventory/update',
                headers=self._headers(),
                json={'inventoryList': payloads},
                timeout=15,
            )
            return PushResult(
                success=resp.ok,
                response_status=resp.status_code,
                response_body=resp.json() if resp.content else {},
            )
        except requests.RequestException as exc:
            logger.error('Meesho push_inventory failed: %s', exc)
            return PushResult(success=False, error=str(exc))

    def push_fulfillment(self, fulfillment: ChannelFulfillment) -> PushResult:
        url = f'{BASE_URL}/orders/{fulfillment.channel_order_id}/ship'
        body = {
            'awb_number': fulfillment.awb,
            'courier_name': fulfillment.carrier,
        }
        try:
            resp = requests.post(url, headers=self._headers(), json=body, timeout=15)
            return PushResult(
                success=resp.ok,
                response_status=resp.status_code,
                response_body=resp.json() if resp.content else {},
            )
        except requests.RequestException as exc:
            logger.error('Meesho push_fulfillment failed: %s', exc)
            return PushResult(success=False, error=str(exc))

    def push_refund(self, refund: ChannelRefund) -> PushResult:
        logger.warning('Meesho does not support refund push via API')
        return PushResult(success=False, error='not_supported')

    def push_price(self, updates: List[ChannelPriceUpdate]) -> PushResult:
        logger.warning('Meesho does not support price push via API')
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
            logger.error('Meesho cancel_order failed: %s', exc)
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
        events = ['ORDER_APPROVED', 'ORDER_CANCELLED', 'RETURN_CREATED']
        registered = []
        for event in events:
            try:
                resp = requests.post(
                    f'{BASE_URL}/webhooks',
                    headers=self._headers(),
                    json={'eventType': event, 'callbackUrl': callback_url},
                    timeout=15,
                )
                if resp.ok:
                    registered.append(WebhookRegistration(event_type=event, url=callback_url))
            except requests.RequestException as exc:
                logger.error('Meesho register_webhooks [%s] failed: %s', event, exc)
        return registered

    # === Normalisation helpers ===

    def _normalise_order(self, raw: dict) -> ChannelOrder:
        # Meesho uses subOrderNo as primary order identifier
        order_id = str(raw.get('subOrderNo', raw.get('orderId', '')))
        sa = raw.get('shippingAddress', {})
        ba = raw.get('billingAddress', sa)
        items = [
            ChannelLineItem(
                channel_sku=li.get('sku', ''),
                name=li.get('productName', ''),
                quantity=li.get('quantity', 1),
                unit_price_paise=int(li.get('unitPrice', 0) * 100),
            )
            for li in raw.get('subOrderItems', raw.get('items', []))
        ]
        placed_str = raw.get('orderDate', raw.get('createdAt', ''))
        try:
            placed_at = datetime.fromisoformat(placed_str)
        except (ValueError, TypeError):
            placed_at = datetime.utcnow()
        return ChannelOrder(
            channel_order_id=order_id,
            order_number=str(raw.get('orderNo', order_id)),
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
                line1=sa.get('address', ''),
                city=sa.get('city', ''),
                state=sa.get('state', ''),
                pincode=str(sa.get('pincode', '')),
                phone=sa.get('phone', ''),
            ),
            billing_address=ChannelAddress(
                name=ba.get('name', ''),
                line1=ba.get('address', ''),
                city=ba.get('city', ''),
                state=ba.get('state', ''),
                pincode=str(ba.get('pincode', '')),
            ),
            payment_method=raw.get('paymentMode', 'PREPAID'),
            payment_status=raw.get('paymentStatus', ''),
            subtotal_paise=int(raw.get('subTotal', 0) * 100),
            shipping_paise=0,
            tax_paise=int(raw.get('tax', 0) * 100),
            discount_paise=int(raw.get('discount', 0) * 100),
            grand_total_paise=int(raw.get('orderTotal', 0) * 100),
            channel_fulfillment='SELLER_FULFILLED',
            raw_payload=raw,
        )

    def _normalise_return(self, raw: dict) -> ChannelReturn:
        items = [
            ChannelLineItem(
                channel_sku=li.get('sku', ''),
                name=li.get('productName', ''),
                quantity=li.get('quantity', 1),
                unit_price_paise=int(li.get('unitPrice', 0) * 100),
            )
            for li in raw.get('items', [])
        ]
        initiated_str = raw.get('returnDate', raw.get('createdAt', ''))
        try:
            initiated_at = datetime.fromisoformat(initiated_str)
        except (ValueError, TypeError):
            initiated_at = datetime.utcnow()
        return ChannelReturn(
            channel_return_id=str(raw.get('returnId', '')),
            channel_order_id=str(raw.get('subOrderNo', raw.get('orderId', ''))),
            reason=raw.get('returnReason', ''),
            line_items=items,
            initiated_at=initiated_at,
            status=raw.get('status', ''),
            raw_payload=raw,
        )
