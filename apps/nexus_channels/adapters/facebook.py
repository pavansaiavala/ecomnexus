"""
Facebook / Meta Commerce API adapter.

API Base: https://graph.facebook.com/v18.0/
Auth: Page/System User Access Token
Docs: https://developers.facebook.com/docs/commerce-manager/catalog-api

Supports:
  - Order fetch / backfill (Commerce Manager orders)
  - Inventory push (catalog batch)
  - Price push (catalog batch)
  - Product push (catalog items)
  - Webhook verification (X-Hub-Signature-256)
"""
from __future__ import annotations

import hashlib
import hmac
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

GRAPH_API_BASE = 'https://graph.facebook.com/v18.0'
REQUEST_TIMEOUT = 20


class FacebookAdapter(AbstractChannelAdapter):
    """Facebook Commerce / Catalog API adapter."""

    channel_code = 'FACEBOOK'
    supports_webhooks = True
    supports_inventory_push = True
    supports_price_push = True
    supports_fulfillment_push = True
    supports_refund_push = False
    supports_product_push = True
    rate_limit_per_minute = 200

    def __init__(self, connection):
        super().__init__(connection)
        creds = decrypt_credentials(connection.credentials)
        self.access_token = creds.get('access_token', '')
        self.app_secret = creds.get('app_secret', '')
        self.catalog_id = creds.get('catalog_id', '')
        self.commerce_account_id = creds.get('commerce_account_id', '')
        self.page_id = creds.get('page_id', '')

    def _url(self, path: str) -> str:
        sep = '&' if '?' in path else '?'
        return f'{GRAPH_API_BASE}{path}{sep}access_token={self.access_token}'

    def _request(self, method: str, path: str, **kwargs):
        url = self._url(path)
        return super()._request(method, url, timeout=REQUEST_TIMEOUT, **kwargs)

    # ------------------------------------------------------------------
    # Webhooks
    # ------------------------------------------------------------------

    def verify_webhook(self, headers: dict, body: bytes) -> bool:
        """Verify X-Hub-Signature-256 HMAC-SHA256."""
        signature = headers.get('X-Hub-Signature-256', '')
        if not signature.startswith('sha256='):
            return False
        expected_sig = signature[7:]
        if not self.app_secret:
            logger.warning('Facebook app_secret not configured; webhook verification disabled')
            return True
        expected = hmac.new(
            self.app_secret.encode('utf-8'),
            body,
            hashlib.sha256,
        ).hexdigest()
        return hmac.compare_digest(expected_sig, expected)

    def parse_order_webhook(self, payload: dict) -> ChannelOrder:
        """Parse commerce order webhook payload."""
        entry = payload.get('entry', [{}])[0]
        changes = entry.get('changes', [{}])[0]
        value = changes.get('value', {})
        order_data = value.get('order', {})
        return self._normalize_order(order_data)

    def parse_return_webhook(self, payload: dict) -> ChannelReturn:
        raise NotImplementedError('Facebook return webhooks not yet supported')

    def register_webhooks(self, callback_url: str) -> List[WebhookRegistration]:
        """Register order webhooks for the commerce account."""
        results = []
        if not self.page_id:
            return results
        try:
            resp = self._request(
                'POST',
                f'/{self.page_id}/subscribed_apps',
                json={
                    'subscribed_fields': ['commerce_orders'],
                    'callback_url': callback_url,
                },
            )
            if resp.status_code in (200, 201):
                results.append(WebhookRegistration(
                    event_type='commerce_orders',
                    url=callback_url,
                    secret=self.app_secret,
                ))
        except Exception as exc:
            logger.error('Facebook webhook registration failed: %s', exc)
        return results

    # ------------------------------------------------------------------
    # Orders
    # ------------------------------------------------------------------

    def fetch_order(self, channel_order_id: str) -> ChannelOrder:
        if not self.commerce_account_id:
            raise ValueError('commerce_account_id required for Facebook order fetch')
        resp = self._request('GET', f'/{self.commerce_account_id}/orders?ids={channel_order_id}')
        resp.raise_for_status()
        data = resp.json()
        orders = data.get('data', [])
        if not orders:
            raise ValueError(f'Order {channel_order_id} not found')
        return self._normalize_order(orders[0])

    def backfill_orders(self, since: datetime, until: datetime) -> Iterator[ChannelOrder]:
        if not self.commerce_account_id:
            logger.warning('Facebook commerce_account_id not configured')
            return
        params = {
            'filters': f'[{ {"created_time_after": since.isoformat(), "created_time_before": until.isoformat()} }]',
            'limit': 50,
        }
        url = f'/{self.commerce_account_id}/orders'
        while url:
            resp = self._request('GET', url, params=params)
            resp.raise_for_status()
            data = resp.json()
            for order in data.get('data', []):
                try:
                    yield self._normalize_order(order)
                except Exception as exc:
                    logger.warning('Facebook order normalization failed: %s', exc)
            url = data.get('paging', {}).get('next')
            params = {}

    def _normalize_order(self, order: dict) -> ChannelOrder:
        order_id = str(order.get('id', ''))
        buyer = order.get('buyer_details', {})
        shipping = order.get('shipping_address', {})
        items = order.get('items', [])

        line_items = []
        for item in items:
            line_items.append(ChannelLineItem(
                channel_sku=str(item.get('retailer_id', item.get('id', ''))),
                name=item.get('name', ''),
                quantity=int(item.get('quantity', 1)),
                unit_price_paise=int(float(item.get('price_per_unit', {}).get('amount', 0)) * 100),
            ))

        placed_at = self._parse_ts(order.get('created_time'))

        return ChannelOrder(
            channel_order_id=order_id,
            order_number=order.get('order_id', order_id),
            placed_at=placed_at,
            customer=ChannelCustomer(
                channel_customer_id=str(buyer.get('id', '')),
                name=buyer.get('name', ''),
                email=buyer.get('email', ''),
                phone=buyer.get('phone', ''),
            ),
            line_items=line_items,
            shipping_address=ChannelAddress(
                name=shipping.get('name', ''),
                line1=shipping.get('street1', ''),
                line2=shipping.get('street2', ''),
                city=shipping.get('city', ''),
                state=shipping.get('state', ''),
                pincode=shipping.get('postal_code', ''),
                country=shipping.get('country', 'IN'),
                phone=shipping.get('phone', ''),
            ),
            billing_address=ChannelAddress(
                name=shipping.get('name', ''),
                line1=shipping.get('street1', ''),
                city=shipping.get('city', ''),
                state=shipping.get('state', ''),
                pincode=shipping.get('postal_code', ''),
                country=shipping.get('country', 'IN'),
            ),
            payment_method=order.get('payment_method', 'unknown'),
            payment_status=order.get('payment_status', 'unknown'),
            subtotal_paise=int(float(order.get('subtotal', {}).get('amount', 0)) * 100),
            shipping_paise=int(float(order.get('shipping_cost', {}).get('amount', 0)) * 100),
            tax_paise=int(float(order.get('tax', {}).get('amount', 0)) * 100),
            discount_paise=int(float(order.get('discount', {}).get('amount', 0)) * 100),
            grand_total_paise=int(float(order.get('total', {}).get('amount', 0)) * 100),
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
        if not self.catalog_id:
            return PushResult(success=False, error='catalog_id not configured')
        requests_list = []
        for update in updates:
            requests_list.append({
                'method': 'UPDATE',
                'data': {
                    'id': update.channel_sku,
                    'availability': 'in stock' if update.available_qty > 0 else 'out of stock',
                    'inventory': update.available_qty,
                },
            })
        try:
            resp = self._request(
                'POST',
                f'/{self.catalog_id}/batch',
                json={'requests': requests_list},
            )
            resp.raise_for_status()
            data = resp.json()
            errors = data.get('errors', [])
            if errors:
                return PushResult(success=False, error=str(errors))
            return PushResult(success=True)
        except Exception as exc:
            return PushResult(success=False, error=str(exc)[:200])

    # ------------------------------------------------------------------
    # Price
    # ------------------------------------------------------------------

    def push_price(self, updates: List[ChannelPriceUpdate]) -> PushResult:
        if not self.catalog_id:
            return PushResult(success=False, error='catalog_id not configured')
        requests_list = []
        for update in updates:
            requests_list.append({
                'method': 'UPDATE',
                'data': {
                    'id': update.channel_sku,
                    'price': str(update.price_paise / 100),
                    'currency': 'INR',
                },
            })
        try:
            resp = self._request(
                'POST',
                f'/{self.catalog_id}/batch',
                json={'requests': requests_list},
            )
            resp.raise_for_status()
            data = resp.json()
            errors = data.get('errors', [])
            if errors:
                return PushResult(success=False, error=str(errors))
            return PushResult(success=True)
        except Exception as exc:
            return PushResult(success=False, error=str(exc)[:200])

    # ------------------------------------------------------------------
    # Fulfillment
    # ------------------------------------------------------------------

    def push_fulfillment(self, fulfillment: ChannelFulfillment) -> PushResult:
        """Facebook Commerce fulfillment is handled via order shipments API."""
        try:
            payload = {
                'tracking_number': fulfillment.awb,
                'tracking_company': fulfillment.carrier,
                'items': [
                    {'retailer_id': li.channel_sku, 'quantity': li.quantity}
                    for li in fulfillment.line_items
                ],
            }
            resp = self._request(
                'POST',
                f'/{fulfillment.channel_order_id}/shipments',
                json=payload,
            )
            if resp.status_code in (200, 201):
                return PushResult(success=True)
            return PushResult(success=False, error=f'HTTP {resp.status_code}: {resp.text[:200]}')
        except Exception as exc:
            return PushResult(success=False, error=str(exc)[:200])

    # ------------------------------------------------------------------
    # Refund / Cancel
    # ------------------------------------------------------------------

    def push_refund(self, refund: ChannelRefund) -> PushResult:
        return PushResult(success=False, error='Facebook refund push not supported')

    def cancel_order(self, channel_order_id: str, reason: str) -> PushResult:
        try:
            resp = self._request(
                'POST',
                f'/{channel_order_id}/cancellations',
                json={'reason': reason},
            )
            if resp.status_code in (200, 201):
                return PushResult(success=True)
            return PushResult(success=False, error=f'HTTP {resp.status_code}: {resp.text[:200]}')
        except Exception as exc:
            return PushResult(success=False, error=str(exc)[:200])

    # ------------------------------------------------------------------
    # Products
    # ------------------------------------------------------------------

    def push_products(self, products: List[ChannelProductPayload]) -> List[PushResult]:
        if not self.catalog_id:
            return [PushResult(success=False, error='catalog_id not configured') for _ in products]
        requests_list = []
        for product in products:
            requests_list.append({
                'method': 'UPDATE',
                'data': {
                    'id': product.channel_sku,
                    'name': product.name,
                    'description': product.description,
                    'price': str(product.price_paise / 100),
                    'currency': 'INR',
                    'availability': 'in stock' if (product.inventory_qty or 0) > 0 else 'out of stock',
                    'inventory': product.inventory_qty or 0,
                    'image_url': product.images[0] if product.images else '',
                },
            })
        try:
            resp = self._request(
                'POST',
                f'/{self.catalog_id}/batch',
                json={'requests': requests_list},
            )
            resp.raise_for_status()
            data = resp.json()
            errors = data.get('errors', [])
            if errors:
                return [PushResult(success=False, error=str(errors))]
            return [PushResult(success=True) for _ in products]
        except Exception as exc:
            return [PushResult(success=False, error=str(exc)[:200]) for _ in products]

    def fetch_products(self, limit: int = 50, offset: int = 0) -> List[ChannelProductPayload]:
        if not self.catalog_id:
            return []
        try:
            resp = self._request(
                'GET',
                f'/{self.catalog_id}/products?limit={limit}&offset={offset}',
            )
            resp.raise_for_status()
            data = resp.json()
            results = []
            for item in data.get('data', []):
                results.append(ChannelProductPayload(
                    channel_sku=item.get('id', ''),
                    name=item.get('name', ''),
                    description=item.get('description', ''),
                    price_paise=int(float(item.get('price', 0)) * 100),
                    images=[item.get('image_url', '')],
                    inventory_qty=item.get('inventory', 0),
                ))
            return results
        except Exception as exc:
            logger.error('Facebook fetch_products failed: %s', exc)
            return []

    # ------------------------------------------------------------------
    # Health
    # ------------------------------------------------------------------

    def health_check(self) -> HealthStatus:
        if not self.access_token:
            return HealthStatus(healthy=False, error='Access token not configured')
        start = datetime.now()
        try:
            resp = self._request('GET', '/me')
            latency_ms = int((datetime.now() - start).total_seconds() * 1000)
            if resp.status_code == 200:
                return HealthStatus(healthy=True, latency_ms=latency_ms, checked_at=datetime.now(tz.utc))
            return HealthStatus(healthy=False, latency_ms=latency_ms, error=f'HTTP {resp.status_code}', checked_at=datetime.now(tz.utc))
        except requests.exceptions.Timeout:
            latency_ms = int((datetime.now() - start).total_seconds() * 1000)
            return HealthStatus(healthy=False, latency_ms=latency_ms, error='Request timeout', checked_at=datetime.now(tz.utc))
        except Exception as e:
            latency_ms = int((datetime.now() - start).total_seconds() * 1000)
            return HealthStatus(healthy=False, latency_ms=latency_ms, error=str(e)[:200], checked_at=datetime.now(tz.utc))
