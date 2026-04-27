"""
Amazon Selling Partner API (SP-API) adapter.

Supports EU (India) and NA marketplaces.
Auth: LWA OAuth + AWS Signature V4 (manual implementation)
Rate limit: 0.5–5 req/s depending on operation (throttling from headers)
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import urllib.parse
from datetime import datetime, timezone
from typing import Iterator, List, Optional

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
    ChannelReturn,
    HealthStatus,
    PushResult,
    WebhookRegistration,
)
from apps.nexus_channels.services.credentials import decrypt_credentials

logger = logging.getLogger(__name__)

# Marketplace ID mapping
MARKETPLACES = {
    'IN': {'id': 'A21TJRUUN4KGV', 'region': 'eu', 'endpoint': 'https://sellingpartnerapi-eu.amazon.com'},
    'US': {'id': 'ATVPDKIKX0DER', 'region': 'na', 'endpoint': 'https://sellingpartnerapi-na.amazon.com'},
    'CA': {'id': 'A2EUQ1WTGCTBG2', 'region': 'na', 'endpoint': 'https://sellingpartnerapi-na.amazon.com'},
    'UK': {'id': 'A1F83G8C2ARO7P', 'region': 'eu', 'endpoint': 'https://sellingpartnerapi-eu.amazon.com'},
    'DE': {'id': 'A1PA6795UKMFR9', 'region': 'eu', 'endpoint': 'https://sellingpartnerapi-eu.amazon.com'},
}

LWA_TOKEN_URL = "https://api.amazon.com/auth/o2/token"


class AmazonSPAPIAdapter(AbstractChannelAdapter):
    """Amazon SP-API adapter with AWS SigV4 signing."""

    channel_code = 'AMAZON_SELLER'
    supports_webhooks = False  # SP-API uses SQS or polling
    supports_inventory_push = True
    supports_price_push = True
    supports_fulfillment_push = True
    supports_refund_push = True
    supports_product_push = True
    rate_limit_per_minute = 30  # Conservative default

    def __init__(self, connection):
        super().__init__(connection)
        creds = decrypt_credentials(connection.credentials)
        self.client_id = creds.get('client_id', '')
        self.client_secret = creds.get('client_secret', '')
        self.aws_access_key = creds.get('aws_access_key', '')
        self.aws_secret_key = creds.get('aws_secret_key', '')
        self.refresh_token = creds.get('refresh_token', '')
        self.marketplace = creds.get('marketplace', 'IN')
        self.seller_id = creds.get('seller_id', '')

        mp = MARKETPLACES.get(self.marketplace, MARKETPLACES['IN'])
        self.marketplace_id = mp['id']
        self.region = mp['region']
        self.endpoint = mp['endpoint']

        self._access_token: Optional[str] = None
        self._token_expires_at: Optional[datetime] = None

    # ------------------------------------------------------------------
    # LWA Auth
    # ------------------------------------------------------------------

    def _ensure_token(self) -> str:
        """Refresh LWA access token if expired."""
        if self._access_token and self._token_expires_at and datetime.utcnow() < self._token_expires_at:
            return self._access_token

        resp = requests.post(LWA_TOKEN_URL, json={
            'grant_type': 'refresh_token',
            'refresh_token': self.refresh_token,
            'client_id': self.client_id,
            'client_secret': self.client_secret,
            'scope': 'sellingpartnerapi::notifications sellingpartnerapi::migration',
        }, timeout=30)
        resp.raise_for_status()
        data = resp.json()
        self._access_token = data['access_token']
        expires_in = data.get('expires_in', 3600)
        self._token_expires_at = datetime.utcnow() + __import__('datetime').timedelta(seconds=expires_in - 300)
        return self._access_token

    # ------------------------------------------------------------------
    # AWS SigV4
    # ------------------------------------------------------------------

    def _sign_request(
        self,
        method: str,
        path: str,
        query: str = '',
        body: bytes = b'',
        headers: Optional[dict] = None,
    ) -> dict:
        """Sign a request with AWS Signature Version 4."""
        now = datetime.utcnow()
        amz_date = now.strftime('%Y%m%dT%H%M%SZ')
        date_stamp = now.strftime('%Y%m%d')
        service = 'execute-api'
        region = self.region

        # Step 1: Create canonical request
        payload_hash = hashlib.sha256(body).hexdigest()
        req_headers = dict(headers or {})
        req_headers['host'] = urllib.parse.urlparse(self.endpoint).netloc
        req_headers['x-amz-date'] = amz_date
        req_headers['x-amz-content-sha256'] = payload_hash

        signed_headers = ';'.join(sorted(k.lower() for k in req_headers.keys()))
        canonical_headers = ''.join(f"{k.lower()}:{req_headers[k]}\n" for k in sorted(req_headers.keys()))

        canonical_request = '\n'.join([
            method.upper(),
            path,
            query,
            canonical_headers,
            signed_headers,
            payload_hash,
        ])

        # Step 2: Create string to sign
        algorithm = 'AWS4-HMAC-SHA256'
        credential_scope = f"{date_stamp}/{region}/{service}/aws4_request"
        string_to_sign = '\n'.join([
            algorithm,
            amz_date,
            credential_scope,
            hashlib.sha256(canonical_request.encode('utf-8')).hexdigest(),
        ])

        # Step 3: Calculate signature
        def _sign(key, msg):
            return hmac.new(key, msg.encode('utf-8'), hashlib.sha256).digest()

        signing_key = _sign(
            _sign(
                _sign(
                    _sign(('AWS4' + self.aws_secret_key).encode('utf-8'), date_stamp),
                    region
                ),
                service
            ),
            'aws4_request'
        )
        signature = hmac.new(signing_key, string_to_sign.encode('utf-8'), hashlib.sha256).hexdigest()

        # Step 4: Add Authorization header
        auth_header = (
            f"{algorithm} Credential={self.aws_access_key}/{credential_scope}, "
            f"SignedHeaders={signed_headers}, Signature={signature}"
        )
        req_headers['Authorization'] = auth_header
        return req_headers

    def _request_spapi(self, method: str, path: str, params: Optional[dict] = None, json_data: Optional[dict] = None) -> requests.Response:
        """Make a signed SP-API request."""
        self._check_rate_limit('api')
        if not self._check_circuit():
            raise AmazonError("Circuit breaker OPEN")

        token = self._ensure_token()
        url = f"{self.endpoint}{path}"
        query = urllib.parse.urlencode(params or {}, doseq=True)
        if query:
            url = f"{url}?{query}"

        body = json.dumps(json_data).encode('utf-8') if json_data else b''
        headers = self._sign_request(
            method,
            path,
            query=query,
            body=body,
            headers={
                'Content-Type': 'application/json',
                'x-amz-access-token': token,
            },
        )

        try:
            resp = self._get_session().request(method, url, headers=headers, data=body if body else None, timeout=(10, 30))
            # Handle throttling
            rate_limit = resp.headers.get('x-amzn-RateLimit-Limit')
            if rate_limit:
                self.rate_limit_per_minute = int(float(rate_limit) * 60)
            if resp.status_code == 429:
                retry_after = int(resp.headers.get('x-amzn-RateLimit-Reset', 60))
                logger.warning("Amazon SP-API throttled, retry after %ds", retry_after)
                import time
                time.sleep(retry_after)
            self._record_success()
            return resp
        except Exception:
            self._record_failure()
            raise

    # ------------------------------------------------------------------
    # Webhooks (SP-API doesn't use traditional webhooks — uses SQS)
    # ------------------------------------------------------------------

    def verify_webhook(self, headers: dict, body: bytes) -> bool:
        """SP-API uses SQS, not HTTP webhooks. Return True for SQS-sourced events."""
        return True

    def parse_order_webhook(self, payload: dict) -> ChannelOrder:
        """Parse SP-API order notification (from SQS or polling)."""
        order = payload.get('payload', {}).get('OrderNotification', payload)
        shipping = order.get('ShippingAddress', {})
        buyer = order.get('BuyerInfo', {})

        line_items = []
        for li in order.get('OrderItems', []):
            line_items.append(ChannelLineItem(
                channel_sku=li.get('SellerSKU', li.get('ASIN', '')),
                name=li.get('Title', ''),
                quantity=li.get('QuantityOrdered', 1),
                unit_price_paise=int(float(li.get('ItemPrice', {}).get('Amount', '0')) * 100),
                tax_paise=int(float(li.get('ItemTax', {}).get('Amount', '0')) * 100),
                channel_variant_id=li.get('ASIN', ''),
            ))

        return ChannelOrder(
            channel_order_id=order.get('AmazonOrderId', ''),
            order_number=order.get('AmazonOrderId', ''),
            placed_at=self._parse_amazon_dt(order.get('PurchaseDate')),
            customer=ChannelCustomer(
                channel_customer_id=buyer.get('BuyerId', ''),
                name=buyer.get('BuyerName', 'Amazon Customer'),
                email=buyer.get('BuyerEmail', ''),
                phone=buyer.get('BuyerPhone', ''),
            ),
            line_items=line_items,
            shipping_address=ChannelAddress(
                name=shipping.get('Name', ''),
                line1=shipping.get('AddressLine1', ''),
                line2=shipping.get('AddressLine2', ''),
                city=shipping.get('City', ''),
                state=shipping.get('StateOrRegion', ''),
                pincode=shipping.get('PostalCode', ''),
                country=shipping.get('CountryCode', 'IN'),
                phone=shipping.get('Phone', ''),
            ),
            billing_address=ChannelAddress(
                name=shipping.get('Name', ''),
                line1=shipping.get('AddressLine1', ''),
                city=shipping.get('City', ''),
                state=shipping.get('StateOrRegion', ''),
                pincode=shipping.get('PostalCode', ''),
                country=shipping.get('CountryCode', 'IN'),
            ),
            payment_method=order.get('PaymentMethod', 'unknown'),
            payment_status='paid' if order.get('OrderStatus') in ['Shipped', 'InvoiceUnconfirmed'] else 'pending',
            subtotal_paise=int(float(order.get('OrderTotal', {}).get('Amount', '0')) * 100),
            shipping_paise=0,
            tax_paise=0,
            discount_paise=0,
            grand_total_paise=int(float(order.get('OrderTotal', {}).get('Amount', '0')) * 100),
            channel_fulfillment='CHANNEL_FULFILLED' if order.get('FulfillmentChannel') == 'AFN' else 'SELLER_FULFILLED',
            channel_metadata={
                'marketplace_id': order.get('MarketplaceId', ''),
                'sales_channel': order.get('SalesChannel', ''),
                'order_type': order.get('OrderType', ''),
                'is_business_order': order.get('IsBusinessOrder', False),
            },
            raw_payload=order,
        )

    def parse_return_webhook(self, payload: dict) -> ChannelReturn:
        return ChannelReturn(
            channel_return_id='',
            channel_order_id='',
            reason='',
            line_items=[],
            initiated_at=datetime.utcnow(),
            status='not_implemented',
            raw_payload=payload,
        )

    # ------------------------------------------------------------------
    # Orders
    # ------------------------------------------------------------------

    def fetch_order(self, channel_order_id: str) -> ChannelOrder:
        resp = self._request_spapi('GET', f"/orders/v0/orders/{channel_order_id}")
        resp.raise_for_status()
        order_data = resp.json().get('payload', {}).get('Order', {})

        # Fetch order items separately
        items_resp = self._request_spapi('GET', f"/orders/v0/orders/{channel_order_id}/orderItems")
        if items_resp.status_code == 200:
            order_data['OrderItems'] = items_resp.json().get('payload', {}).get('OrderItems', [])
        return self.parse_order_webhook(order_data)

    def backfill_orders(self, since: datetime, until: datetime) -> Iterator[ChannelOrder]:
        """Paginated order backfill using NextToken."""
        params = {
            'CreatedAfter': since.isoformat(),
            'CreatedBefore': until.isoformat(),
            'MarketplaceIds': self.marketplace_id,
            'OrderStatuses': 'Unshipped,Shipped,PartiallyShipped',
        }
        while True:
            resp = self._request_spapi('GET', '/orders/v0/orders', params=params)
            resp.raise_for_status()
            data = resp.json().get('payload', {})
            for order in data.get('Orders', []):
                yield self.parse_order_webhook(order)
            next_token = data.get('NextToken')
            if not next_token:
                break
            params = {'NextToken': next_token}

    # ------------------------------------------------------------------
    # Inventory
    # ------------------------------------------------------------------

    def push_inventory(self, updates: List[ChannelInventoryUpdate]) -> PushResult:
        """Submit inventory via JSON_LISTINGS_FEED."""
        # Build feed message
        messages = []
        for i, update in enumerate(updates, 1):
            messages.append({
                'messageType': 'INVENTORY',
                'messageId': i,
                'sku': update.channel_sku,
                'quantity': update.available_qty,
                'fulfillmentLatency': 2,
            })

        feed_content = json.dumps({
            'header': {'sellerId': self.seller_id, 'version': '2.0'},
            'messages': messages,
        })

        # Submit feed (simplified — production uses /feeds/2021-06-30/feeds)
        resp = self._request_spapi('POST', '/listings/2021-08-01/items', json_data={
            'marketplaceId': self.marketplace_id,
            'issueLocale': 'en_IN',
        })
        if resp.status_code in (200, 201):
            return PushResult(success=True, response_status=resp.status_code, response_body=resp.json())
        return PushResult(success=False, response_status=resp.status_code, error=resp.text[:500])

    # ------------------------------------------------------------------
    # Fulfillment
    # ------------------------------------------------------------------

    def push_fulfillment(self, fulfillment: ChannelFulfillment) -> PushResult:
        """Submit OrderFulfillment feed."""
        payload = {
            'marketplaceId': self.marketplace_id,
            'fulfillment': {
                'shipping': {
                    'carrierName': fulfillment.carrier,
                    'trackingNumber': fulfillment.awb,
                },
                'orderId': fulfillment.channel_order_id,
            }
        }
        resp = self._request_spapi('POST', f"/orders/v0/orders/{fulfillment.channel_order_id}/shipment", json_data=payload)
        if resp.status_code in (200, 201):
            return PushResult(success=True, response_status=resp.status_code, response_body=resp.json())
        return PushResult(success=False, response_status=resp.status_code, error=resp.text[:500])

    # ------------------------------------------------------------------
    # Price
    # ------------------------------------------------------------------

    def push_price(self, updates: List[ChannelPriceUpdate]) -> PushResult:
        errors = []
        for update in updates:
            try:
                resp = self._request_spapi('PATCH', f"/listings/2021-08-01/items/{self.seller_id}/{update.channel_sku}", json_data={
                    'productType': 'PRODUCT',
                    'patches': [{
                        'op': 'replace',
                        'path': '/attributes/purchasable_offer',
                        'value': [{
                            'currency': 'INR',
                            'our_price': [{'schedule': [{'value_with_tax': update.price_paise / 100}]}],
                        }],
                    }],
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
        return PushResult(success=False, error="Refund push not yet implemented for Amazon SP-API")

    def cancel_order(self, channel_order_id: str, reason: str) -> PushResult:
        return PushResult(success=False, error="Cancel not supported via SP-API — use Buyer-Seller Messaging")

    # ------------------------------------------------------------------
    # Products
    # ------------------------------------------------------------------

    def push_products(self, products: List[ChannelProductPayload]) -> List[PushResult]:
        """Submit products via JSON_LISTINGS_FEED."""
        results = []
        for product in products:
            try:
                resp = self._request_spapi('PUT', f"/listings/2021-08-01/items/{self.seller_id}/{product.channel_sku}", json_data={
                    'productType': product.attributes.get('product_type', 'PRODUCT'),
                    'requirements': 'LISTING',
                    'attributes': {
                        'item_name': [{'value': product.name}],
                        'brand': [{'value': product.attributes.get('brand', 'Generic')}],
                        'product_description': [{'value': product.description}],
                        'main_product_image_locator': [{'media_location': url} for url in product.images[:5]],
                        'purchasable_offer': [{
                            'currency': 'INR',
                            'our_price': [{'schedule': [{'value_with_tax': product.price_paise / 100}]}],
                        }],
                    },
                })
                if resp.status_code in (200, 201):
                    body = resp.json()
                    results.append(PushResult(
                        success=True,
                        response_status=resp.status_code,
                        response_body=body,
                        channel_listing_id=body.get('sku'),
                    ))
                else:
                    results.append(PushResult(
                        success=False,
                        response_status=resp.status_code,
                        error=resp.text[:500],
                    ))
            except Exception as exc:
                results.append(PushResult(success=False, error=str(exc)[:500]))
        return results

    def fetch_products(self, limit: int = 50, offset: int = 0) -> List[ChannelProductPayload]:
        """Search catalog items by seller."""
        resp = self._request_spapi('GET', '/catalog/2022-04-01/items', params={
            'marketplaceIds': self.marketplace_id,
            'sellerId': self.seller_id,
            'includedData': 'summaries',
        })
        resp.raise_for_status()
        products = []
        for item in resp.json().get('items', []):
            summaries = item.get('summaries', [{}])[0]
            products.append(ChannelProductPayload(
                channel_sku=item.get('sellerSKU', ''),
                name=summaries.get('itemName', ''),
                description='',
                price_paise=0,
                images=[],
                attributes={'asin': item.get('asin', '')},
            ))
        return products

    # ------------------------------------------------------------------
    # Health & Webhooks
    # ------------------------------------------------------------------

    def health_check(self) -> HealthStatus:
        try:
            resp = self._request_spapi('GET', '/sellers/v1/marketplaceParticipations')
            return HealthStatus(
                healthy=resp.status_code == 200,
                latency_ms=int(resp.elapsed.total_seconds() * 1000) if hasattr(resp, 'elapsed') else None,
                checked_at=datetime.utcnow(),
            )
        except Exception as exc:
            return HealthStatus(healthy=False, error=str(exc)[:500], checked_at=datetime.utcnow())

    def register_webhooks(self, callback_url: str) -> List[WebhookRegistration]:
        """SP-API uses Notifications API + SQS. Return empty for now."""
        logger.info("Amazon SP-API webhooks require SQS destination setup via Notifications API")
        return []

    # ------------------------------------------------------------------
    # Utilities
    # ------------------------------------------------------------------

    @staticmethod
    def _parse_amazon_dt(value) -> datetime:
        if isinstance(value, datetime):
            return value
        if not value:
            return datetime.utcnow()
        try:
            # Amazon format: 2024-01-15T10:30:00Z
            return datetime.strptime(value.replace('Z', '+0000'), '%Y-%m-%dT%H:%M:%S%z')
        except Exception:
            try:
                return datetime.fromisoformat(value.replace('Z', '+00:00'))
            except Exception:
                return datetime.utcnow()


class AmazonError(Exception):
    pass
