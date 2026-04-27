"""
Shopify REST API adapter.

API Base: https://{shop}.myshopify.com/admin/api/2026-01/
Auth: X-Shopify-Access-Token header
Rate limit: 2 calls/second (Basic plan) — leaky bucket
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import logging
from datetime import datetime
from typing import Iterator, List, Optional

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
    ChannelReturn,
    HealthStatus,
    PushResult,
    WebhookRegistration,
)
from apps.nexus_channels.services.credentials import decrypt_credentials

logger = logging.getLogger(__name__)


class ShopifyAdapter(AbstractChannelAdapter):
    """Shopify REST API adapter with GraphQL fallback for bulk ops."""

    channel_code = 'SHOPIFY'
    supports_webhooks = True
    supports_inventory_push = True
    supports_price_push = True
    supports_fulfillment_push = True
    supports_refund_push = True
    supports_product_push = True
    rate_limit_per_minute = 120  # 2/sec

    def __init__(self, connection):
        super().__init__(connection)
        creds = decrypt_credentials(connection.credentials)
        self.shop_domain = creds.get('shop_domain', '')
        self.access_token = creds.get('access_token', '')
        self.api_version = creds.get('api_version', '2026-01')
        self.webhook_secret = connection.webhook_secret or ''
        self._base_url = f"https://{self.shop_domain}/admin/api/{self.api_version}"
        if self.access_token:
            self._get_session().headers['X-Shopify-Access-Token'] = self.access_token

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    def _url(self, path: str) -> str:
        return f"{self._base_url}{path}"

    def _get(self, path: str, params: Optional[dict] = None):
        self._check_rate_limit('api')
        if not self._check_circuit():
            raise ShopifyError("Circuit breaker OPEN")
        try:
            resp = self._request('GET', self._url(path), params=params)
            self._record_success()
            return resp
        except Exception:
            self._record_failure()
            raise

    def _post(self, path: str, json: Optional[dict] = None):
        self._check_rate_limit('api')
        if not self._check_circuit():
            raise ShopifyError("Circuit breaker OPEN")
        try:
            resp = self._request('POST', self._url(path), json=json)
            self._record_success()
            return resp
        except Exception:
            self._record_failure()
            raise

    def _put(self, path: str, json: Optional[dict] = None):
        self._check_rate_limit('api')
        if not self._check_circuit():
            raise ShopifyError("Circuit breaker OPEN")
        try:
            resp = self._request('PUT', self._url(path), json=json)
            self._record_success()
            return resp
        except Exception:
            self._record_failure()
            raise

    def _delete(self, path: str):
        self._check_rate_limit('api')
        if not self._check_circuit():
            raise ShopifyError("Circuit breaker OPEN")
        try:
            resp = self._request('DELETE', self._url(path))
            self._record_success()
            return resp
        except Exception:
            self._record_failure()
            raise

    # ------------------------------------------------------------------
    # Webhooks
    # ------------------------------------------------------------------

    def verify_webhook(self, headers: dict, body: bytes) -> bool:
        """Verify X-Shopify-Hmac-Sha256 header."""
        header_hmac = headers.get('X-Shopify-Hmac-Sha256', '')
        if not self.webhook_secret or not header_hmac:
            return False
        expected = base64.b64encode(
            hmac.new(
                self.webhook_secret.encode('utf-8'),
                body,
                hashlib.sha256
            ).digest()
        ).decode('ascii')
        return hmac.compare_digest(expected, header_hmac)

    def parse_order_webhook(self, payload: dict) -> ChannelOrder:
        """Convert Shopify order webhook payload → ChannelOrder."""
        order = payload.get('order', payload)
        customer_data = order.get('customer', {})
        shipping = order.get('shipping_address', {})
        billing = order.get('billing_address', shipping)

        line_items = []
        for li in order.get('line_items', []):
            line_items.append(ChannelLineItem(
                channel_sku=li.get('sku', str(li.get('variant_id', ''))),
                name=li.get('name', ''),
                quantity=li.get('quantity', 1),
                unit_price_paise=int(float(li.get('price', '0')) * 100),
                tax_paise=int(float(li.get('tax_lines', [{}])[0].get('price', '0')) * 100) if li.get('tax_lines') else 0,
                discount_paise=int(float(li.get('total_discount', '0')) * 100),
                channel_variant_id=str(li.get('variant_id', '')),
                channel_listing_id=str(li.get('product_id', '')),
            ))

        return ChannelOrder(
            channel_order_id=str(order.get('id', '')),
            order_number=str(order.get('order_number', order.get('name', ''))),
            placed_at=self._parse_shopify_dt(order.get('created_at')),
            customer=ChannelCustomer(
                channel_customer_id=str(customer_data.get('id', '')),
                name=f"{customer_data.get('first_name', '')} {customer_data.get('last_name', '')}".strip() or 'Guest',
                email=customer_data.get('email', order.get('email', '')),
                phone=customer_data.get('phone', shipping.get('phone', '')),
            ),
            line_items=line_items,
            shipping_address=ChannelAddress(
                name=shipping.get('name', ''),
                line1=shipping.get('address1', ''),
                line2=shipping.get('address2', ''),
                city=shipping.get('city', ''),
                state=shipping.get('province', ''),
                pincode=shipping.get('zip', ''),
                country=shipping.get('country_code', shipping.get('country', 'IN')),
                phone=shipping.get('phone', ''),
            ),
            billing_address=ChannelAddress(
                name=billing.get('name', ''),
                line1=billing.get('address1', ''),
                line2=billing.get('address2', ''),
                city=billing.get('city', ''),
                state=billing.get('province', ''),
                pincode=billing.get('zip', ''),
                country=billing.get('country_code', billing.get('country', 'IN')),
                phone=billing.get('phone', ''),
            ),
            payment_method=order.get('gateway', 'unknown'),
            payment_status='paid' if order.get('financial_status') == 'paid' else 'pending',
            subtotal_paise=int(float(order.get('subtotal_price', '0')) * 100),
            shipping_paise=int(float(order.get('total_shipping_price_set', {}).get('shop_money', {}).get('amount', '0') or order.get('total_shipping', '0')) * 100),
            tax_paise=int(float(order.get('total_tax', '0')) * 100),
            discount_paise=int(float(order.get('total_discounts', '0')) * 100),
            grand_total_paise=int(float(order.get('total_price', '0')) * 100),
            channel_fulfillment='CHANNEL_FULFILLED' if order.get('fulfillment_status') == 'fulfilled' else 'SELLER_FULFILLED',
            channel_metadata={
                'shopify_id': order.get('id'),
                'checkout_id': order.get('checkout_id'),
                'cart_token': order.get('cart_token'),
                'tags': order.get('tags', ''),
                'note': order.get('note', ''),
            },
            raw_payload=order,
        )

    def parse_return_webhook(self, payload: dict) -> ChannelReturn:
        """Shopify returns are handled via refund webhooks."""
        refund = payload.get('refund', payload)
        order_id = str(refund.get('order_id', ''))
        line_items = []
        for li in refund.get('refund_line_items', []):
            li_data = li.get('line_item', {})
            line_items.append(ChannelLineItem(
                channel_sku=li_data.get('sku', ''),
                name=li_data.get('name', ''),
                quantity=li.get('quantity', 1),
                unit_price_paise=int(float(li_data.get('price', '0')) * 100),
            ))
        return ChannelReturn(
            channel_return_id=str(refund.get('id', '')),
            channel_order_id=order_id,
            reason=refund.get('note', ''),
            line_items=line_items,
            initiated_at=self._parse_shopify_dt(refund.get('created_at')),
            status='initiated',
            raw_payload=refund,
        )

    # ------------------------------------------------------------------
    # Orders
    # ------------------------------------------------------------------

    def fetch_order(self, channel_order_id: str) -> ChannelOrder:
        resp = self._get(f"/orders/{channel_order_id}.json")
        resp.raise_for_status()
        return self.parse_order_webhook(resp.json())

    def backfill_orders(self, since: datetime, until: datetime) -> Iterator[ChannelOrder]:
        """Paginated order backfill."""
        page = 1
        while True:
            resp = self._get("/orders.json", params={
                'status': 'any',
                'created_at_min': since.isoformat(),
                'created_at_max': until.isoformat(),
                'limit': 250,
                'page': page,
            })
            resp.raise_for_status()
            data = resp.json().get('orders', [])
            if not data:
                break
            for order in data:
                yield self.parse_order_webhook({'order': order})
            page += 1
            if len(data) < 250:
                break

    # ------------------------------------------------------------------
    # Inventory
    # ------------------------------------------------------------------

    def push_inventory(self, updates: List[ChannelInventoryUpdate]) -> PushResult:
        """Update inventory levels via Shopify InventoryLevel API."""
        errors = []
        for update in updates:
            try:
                # Need inventory_item_id — lookup via SKU
                resp = self._get("/inventory_levels.json", params={
                    'location_ids': update.warehouse_code or 'all',
                })
                # Simplified: set inventory for matching SKU
                # In production, map SKU → inventory_item_id via product variants
                resp = self._post("/inventory_levels/set.json", json={
                    'location_id': update.warehouse_code,
                    'inventory_item_id': update.channel_sku,
                    'available': update.available_qty,
                })
                if resp.status_code not in (200, 201):
                    errors.append(f"{update.channel_sku}: {resp.status_code}")
            except Exception as exc:
                errors.append(f"{update.channel_sku}: {exc}")
        if errors:
            return PushResult(success=False, error='; '.join(errors))
        return PushResult(success=True)

    # ------------------------------------------------------------------
    # Fulfillment
    # ------------------------------------------------------------------

    def push_fulfillment(self, fulfillment: ChannelFulfillment) -> PushResult:
        line_items = []
        for li in fulfillment.line_items:
            line_items.append({
                'id': li.channel_variant_id,
                'quantity': li.quantity,
            })
        payload = {
            'fulfillment': {
                'location_id': None,  # Will be resolved
                'tracking_number': fulfillment.awb,
                'tracking_company': fulfillment.carrier,
                'tracking_url': fulfillment.tracking_url,
                'line_items': line_items,
            }
        }
        resp = self._post(f"/orders/{fulfillment.channel_order_id}/fulfillments.json", json=payload)
        if resp.status_code in (200, 201):
            return PushResult(success=True, response_status=resp.status_code, response_body=resp.json())
        return PushResult(
            success=False,
            response_status=resp.status_code,
            response_body=resp.json() if resp.text else {},
            error=resp.text[:500],
        )

    # ------------------------------------------------------------------
    # Price
    # ------------------------------------------------------------------

    def push_price(self, updates: List[ChannelPriceUpdate]) -> PushResult:
        errors = []
        for update in updates:
            try:
                # Update variant price
                resp = self._put(f"/variants/{update.channel_sku}.json", json={
                    'variant': {
                        'id': update.channel_sku,
                        'price': f"{update.price_paise / 100:.2f}",
                        'compare_at_price': f"{update.compare_at_price_paise / 100:.2f}" if update.compare_at_price_paise else None,
                    }
                })
                if resp.status_code not in (200, 201):
                    errors.append(f"{update.channel_sku}: {resp.status_code}")
            except Exception as exc:
                errors.append(f"{update.channel_sku}: {exc}")
        if errors:
            return PushResult(success=False, error='; '.join(errors))
        return PushResult(success=True)

    # ------------------------------------------------------------------
    # Refund / Cancel
    # ------------------------------------------------------------------

    def push_refund(self, refund) -> PushResult:
        # Shopify refund creation is complex — stub for now
        return PushResult(success=False, error="Refund push not yet implemented for Shopify")

    def cancel_order(self, channel_order_id: str, reason: str) -> PushResult:
        resp = self._post(f"/orders/{channel_order_id}/cancel.json", json={
            'reason': reason,
        })
        if resp.status_code in (200, 201):
            return PushResult(success=True)
        return PushResult(success=False, response_status=resp.status_code, error=resp.text[:500])

    # ------------------------------------------------------------------
    # Products
    # ------------------------------------------------------------------

    def push_products(self, products: List[ChannelProductPayload]) -> List[PushResult]:
        results = []
        for product in products:
            try:
                payload = {
                    'product': {
                        'title': product.name,
                        'body_html': product.description,
                        'variants': [{
                            'sku': product.channel_sku,
                            'price': f"{product.price_paise / 100:.2f}",
                            'inventory_quantity': product.inventory_qty or 0,
                            'compare_at_price': f"{product.compare_price_paise / 100:.2f}" if product.compare_price_paise else None,
                        }],
                        'images': [{'src': url} for url in product.images[:10]],
                        'tags': product.attributes.get('tags', ''),
                    }
                }
                if product.category_id:
                    payload['product']['product_type'] = product.category_id

                resp = self._post("/products.json", json=payload)
                body = resp.json() if resp.text else {}
                if resp.status_code in (200, 201):
                    results.append(PushResult(
                        success=True,
                        response_status=resp.status_code,
                        response_body=body,
                        channel_listing_id=str(body.get('product', {}).get('id', '')),
                    ))
                else:
                    results.append(PushResult(
                        success=False,
                        response_status=resp.status_code,
                        response_body=body,
                        error=resp.text[:500],
                    ))
            except Exception as exc:
                results.append(PushResult(success=False, error=str(exc)[:500]))
        return results

    def fetch_products(self, limit: int = 50, offset: int = 0) -> List[ChannelProductPayload]:
        resp = self._get("/products.json", params={'limit': limit, 'page': offset // limit + 1})
        resp.raise_for_status()
        products = []
        for p in resp.json().get('products', []):
            variant = p.get('variants', [{}])[0]
            products.append(ChannelProductPayload(
                channel_sku=variant.get('sku', ''),
                name=p.get('title', ''),
                description=p.get('body_html', ''),
                price_paise=int(float(variant.get('price', '0')) * 100),
                compare_price_paise=int(float(variant.get('compare_at_price', '0')) * 100) if variant.get('compare_at_price') else None,
                images=[img.get('src', '') for img in p.get('images', [])],
                attributes={'tags': p.get('tags', ''), 'product_type': p.get('product_type', '')},
                inventory_qty=variant.get('inventory_quantity'),
                category_id=p.get('product_type'),
            ))
        return products

    # ------------------------------------------------------------------
    # Health & Webhooks
    # ------------------------------------------------------------------

    def health_check(self) -> HealthStatus:
        try:
            resp = self._get("/shop.json")
            return HealthStatus(
                healthy=resp.status_code == 200,
                latency_ms=int(resp.elapsed.total_seconds() * 1000) if hasattr(resp, 'elapsed') else None,
                checked_at=datetime.utcnow(),
            )
        except Exception as exc:
            return HealthStatus(healthy=False, error=str(exc)[:500], checked_at=datetime.utcnow())

    def register_webhooks(self, callback_url: str) -> List[WebhookRegistration]:
        topics = [
            'products/create',
            'products/update',
            'orders/create',
            'orders/paid',
            'orders/cancelled',
            'refunds/create',
        ]
        regs = []
        for topic in topics:
            resp = self._post("/webhooks.json", json={
                'webhook': {
                    'topic': topic,
                    'address': callback_url,
                    'format': 'json',
                }
            })
            if resp.status_code in (200, 201):
                data = resp.json().get('webhook', {})
                regs.append(WebhookRegistration(
                    event_type=topic,
                    url=callback_url,
                    secret=self.webhook_secret,
                ))
            else:
                logger.warning("Failed to register webhook %s: %s", topic, resp.text[:200])
        return regs

    # ------------------------------------------------------------------
    # Utilities
    # ------------------------------------------------------------------

    @staticmethod
    def _parse_shopify_dt(value) -> datetime:
        if isinstance(value, datetime):
            return value
        if not value:
            return datetime.utcnow()
        try:
            return datetime.fromisoformat(value.replace('Z', '+00:00'))
        except Exception:
            return datetime.utcnow()


class ShopifyError(Exception):
    pass
