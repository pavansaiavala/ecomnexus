"""
ShopifyIngest — Shopify orders/create webhook adapter.
Follows the exact WooCommerceIngest pattern.

Key difference from WooCommerce:
  WooCommerce HMAC: X-WC-Webhook-Signature header, HEX encoded
  Shopify HMAC:     X-Shopify-Hmac-SHA256 header, BASE64 encoded
"""

import base64
import hashlib
import hmac
import logging

from apps.nexus_core.models import TenantSettings
from apps.nexus_orders.models import (
    CommChannel, FulfilmentType, OrderChannel, PaymentMethod,
)
from apps.nexus_orders.services.order_factory import OrderFactory

logger = logging.getLogger(__name__)


class ShopifyIngest:

    PAYMENT_MAP = {
        'cash_on_delivery':  PaymentMethod.COD,
        'manual':            PaymentMethod.COD,
        'shopify_payments':  PaymentMethod.CARD,
        'credit_card':       PaymentMethod.CARD,
        'paypal':            PaymentMethod.CARD,
        'razorpay':          PaymentMethod.UPI,
        'cashfree':          PaymentMethod.UPI,
        'paytm':             PaymentMethod.UPI,
        'phonepe':           PaymentMethod.UPI,
        'upi':               PaymentMethod.UPI,
        'netbanking':        PaymentMethod.NET_BANKING,
        'bank_transfer':     PaymentMethod.NET_BANKING,
        'wallet':            PaymentMethod.WALLET,
        'simpl':             PaymentMethod.BNPL,
        'lazypay':           PaymentMethod.BNPL,
    }

    @classmethod
    def verify_signature(cls, tenant, payload_bytes: bytes, signature_b64: str) -> bool:
        """
        Verify Shopify HMAC-SHA256.
        Shopify encodes the digest as BASE64, not hex.
        Secret stored in TenantSettings 'shopify_webhook_secret'.
        """
        secret = TenantSettings.get(tenant, 'shopify_webhook_secret', '')
        if not secret:
            logger.warning('No shopify_webhook_secret for tenant %s', tenant.id)
            return False
        expected_digest = hmac.new(secret.encode(), payload_bytes, hashlib.sha256).digest()
        expected_b64    = base64.b64encode(expected_digest).decode()
        return hmac.compare_digest(expected_b64, signature_b64)

    @classmethod
    def normalise_payload(cls, shopify_payload: dict, tenant) -> dict:
        """Map Shopify order format → Nexus OrderFactory payload format."""
        addr     = shopify_payload.get('shipping_address') or shopify_payload.get('billing_address', {})
        billing  = shopify_payload.get('billing_address', {})
        customer = shopify_payload.get('customer', {})

        shipping_address = {
            'name':         addr.get('name', ''),
            'phone':        addr.get('phone', ''),
            'line1':        addr.get('address1', ''),
            'line2':        addr.get('address2', ''),
            'city':         addr.get('city', ''),
            'state':        addr.get('province', ''),
            'state_code':   addr.get('province_code', ''),
            'pincode':      addr.get('zip', ''),
            'country':      addr.get('country', ''),
            'country_code': addr.get('country_code', ''),
        }

        customer_data = {
            'phone': (
                billing.get('phone') or
                customer.get('phone') or
                addr.get('phone', '')
            ),
            'email': (
                customer.get('email') or
                shopify_payload.get('email', '')
            ),
            'name': (
                billing.get('name') or
                f"{customer.get('first_name', '')} {customer.get('last_name', '')}".strip()
            ),
        }

        gateway        = shopify_payload.get('payment_gateway', '').lower()
        payment_method = cls.PAYMENT_MAP.get(gateway, PaymentMethod.PREPAID)

        from decimal import Decimal
        items = []
        for li in shopify_payload.get('line_items', []):
            price_rupees    = Decimal(str(li.get('price', '0') or 0))
            discount_rupees = sum(
                Decimal(str(d.get('amount', 0) or 0)) for d in li.get('discount_allocations', [])
            )
            items.append({
                'sku':                 str(li.get('sku', li.get('variant_id', ''))),
                'product_id':          None,   # Resolved by OrderFactory via SKU
                'variant_id':          None,
                'quantity':            int(li.get('quantity', 1)),
                'unit_price_paise':    int(price_rupees * 100),
                'line_discount_paise': int(discount_rupees * 100),
            })

        shipping_price = Decimal(str(
            (shopify_payload.get('total_shipping_price_set') or {})
            .get('shop_money', {})
            .get('amount', '0') or 0
        ))
        total_discounts = Decimal(str(shopify_payload.get('total_discounts', '0') or 0))

        return {
            'customer':              customer_data,
            'shipping_address':      shipping_address,
            'items':                 items,
            'payment_method':        payment_method,
            'comm_channel':          CommChannel.EMAIL_SMS,
            'coupon_discount_paise': int(total_discounts * 100),
            'shipping_paise':        int(shipping_price * 100),
            'external_order_id':     str(shopify_payload.get('name', shopify_payload.get('id', ''))),
            'source_metadata': {
                'platform':         'SHOPIFY',
                'shopify_id':       str(shopify_payload.get('id', '')),
                'shopify_name':     shopify_payload.get('name', ''),
                'financial_status': shopify_payload.get('financial_status', ''),
            },
        }

    @classmethod
    def ingest_order(
        cls,
        tenant,
        shopify_payload: dict,
        raw_body: bytes = b'',
        signature_b64: str = '',
    ) -> dict:
        """Verify, normalise, create. Returns {success, order_number, order_id, error}."""
        if raw_body and signature_b64:
            if not cls.verify_signature(tenant, raw_body, signature_b64):
                logger.warning('Shopify HMAC invalid for tenant %s', tenant.id)
                return {'success': False, 'error': 'Invalid Shopify webhook signature'}
        try:
            payload = cls.normalise_payload(shopify_payload, tenant)
            order   = OrderFactory.create_from_payload(
                tenant=tenant, payload=payload,
                channel=OrderChannel.WEBSITE,
                fulfilment_type=FulfilmentType.SELF_SHIP,
                validate_token=False,
            )
            logger.info('Shopify order ingested: %s → %s',
                        shopify_payload.get('name'), order.order_number)
            return {'success': True, 'order_number': order.order_number, 'order_id': str(order.id)}
        except Exception as exc:
            logger.exception('ShopifyIngest.ingest_order failed: %s', exc)
            return {'success': False, 'error': str(exc)}
