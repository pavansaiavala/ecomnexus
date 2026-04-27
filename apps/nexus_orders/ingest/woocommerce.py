import hashlib
import hmac
import logging
from decimal import Decimal

from apps.nexus_core.models import TenantSettings
from apps.nexus_orders.models import (
    CommChannel,
    FulfilmentType,
    OrderChannel,
    PaymentMethod,
)
from apps.nexus_orders.services.order_factory import OrderFactory

logger = logging.getLogger(__name__)


class WooCommerceIngest:
    """
    Receives WooCommerce webhook: order.created, order.updated.
    Verifies X-WC-Webhook-Signature HMAC (SHA256, secret from TenantSettings).
    Normalises WC payload to OrderFactory payload format.
    Calls OrderFactory.create_from_payload(validate_token=False).
    """

    WEBHOOK_EVENT_ORDER_CREATED = 'woocommerce_checkout_order_created'

    @classmethod
    def verify_signature(cls, tenant, payload_bytes: bytes, signature: str) -> bool:
        """Verify HMAC-SHA256 signature from WooCommerce webhook."""
        secret = TenantSettings.get(tenant, 'wc_webhook_secret', '')
        if not secret:
            logger.warning(f"No wc_webhook_secret configured for tenant {tenant.id}")
            return False

        expected = hmac.new(
            secret.encode(), payload_bytes, hashlib.sha256
        ).hexdigest()
        return hmac.compare_digest(expected, signature)

    @classmethod
    def normalise_payload(cls, wc_payload: dict, tenant) -> dict:
        """
        Maps WooCommerce order format to Nexus OrderFactory format.
        WC billing → shipping_address
        WC line_items → items (with sku lookup)
        WC payment_method_title → PaymentMethod mapping
        """
        # WC payment method mapping
        PAYMENT_MAP = {
            # COD
            'cod': PaymentMethod.COD,
            'cash_on_delivery': PaymentMethod.COD,
            # UPI / Indian gateways
            'razorpay': PaymentMethod.UPI,
            'cashfree': PaymentMethod.UPI,
            'phonepe': PaymentMethod.UPI,
            'paytm': PaymentMethod.UPI,
            'payu': PaymentMethod.UPI,
            'instamojo': PaymentMethod.UPI,
            'easebuzz': PaymentMethod.UPI,
            # Card gateways
            'ccavenue': PaymentMethod.CARD,
            'stripe': PaymentMethod.CARD,
            'ppcp': PaymentMethod.CARD,
            'paypal': PaymentMethod.CARD,
            'square': PaymentMethod.CARD,
            # Net banking
            'bacs': PaymentMethod.NET_BANKING,
            'cheque': PaymentMethod.NET_BANKING,
            'billdesk': PaymentMethod.NET_BANKING,
            # BNPL
            'simpl': PaymentMethod.BNPL,
            'lazypay': PaymentMethod.BNPL,
            'zestmoney': PaymentMethod.BNPL,
        }

        # Extract billing/shipping
        billing = wc_payload.get('billing', {})
        shipping = wc_payload.get('shipping', {})

        # Use shipping if available, fallback to billing
        address = shipping if shipping.get('address_1') else billing

        shipping_address = {
            "name": f"{address.get('first_name', '')} {address.get('last_name', '')}".strip(),
            "phone": address.get('phone', billing.get('phone', '')),
            "line1": address.get('address_1', ''),
            "line2": address.get('address_2', ''),
            "city": address.get('city', ''),
            "state": address.get('state', ''),
            "state_code": address.get('state', ''),
            "pincode": address.get('postcode', ''),
            "country": address.get('country', ''),
            "country_code": address.get('country', ''),
        }

        # Map line items
        items = []
        for line_item in wc_payload.get('line_items', []):
            product_id = line_item.get('product_id')
            variation_id = line_item.get('variation_id')

            # Handle WC variable products — get SKU from variation
            wc_sku = line_item.get('sku', '') or str(line_item.get('variation_id', ''))
            if not wc_sku and product_id:
                wc_sku = f"WC-{product_id}"

            # Extract meta_data for custom specs (custom products)
            custom_spec = {}
            for meta in line_item.get('meta_data', []):
                if meta.get('key') and not meta['key'].startswith('_'):
                    custom_spec[meta['key']] = meta.get('value', '')

            items.append({
                "sku": wc_sku,
                "product_id": product_id,
                "variant_id": variation_id if variation_id else None,
                "quantity": line_item.get('quantity', 1),
                "unit_price_paise": int(Decimal(str(line_item.get('price', 0) or 0)) * 100),
                "line_discount_paise": 0,
                "custom_spec": custom_spec,
            })

        # Map payment method
        wc_payment = wc_payload.get('payment_method', 'cod')
        payment_method = PAYMENT_MAP.get(wc_payment, PaymentMethod.PREPAID)

        # Determine comm channel from order meta or default
        comm_channel = CommChannel.EMAIL_SMS
        if billing.get('phone') and not billing.get('email'):
            comm_channel = CommChannel.WHATSAPP

        normalised = {
            "customer": {
                "phone": billing.get('phone', ''),
                "email": billing.get('email', ''),
                "name": f"{billing.get('first_name', '')} {billing.get('last_name', '')}".strip(),
            },
            "shipping_address": shipping_address,
            "items": items,
            "payment_method": payment_method,
            "comm_channel": comm_channel,
            "coupon_code": wc_payload.get('coupon_lines', [{}])[0].get('code', ''),
            "coupon_discount_paise": int(Decimal(str(wc_payload.get('discount_total', 0) or 0)) * 100),
            "shipping_paise": int(Decimal(str(wc_payload.get('shipping_total', 0) or 0)) * 100),
            "external_order_id": str(wc_payload.get('id', '')),
            "source_metadata": {
                "wc_order_id": wc_payload.get('id'),
                "wc_status": wc_payload.get('status'),
                "wc_payment_method": wc_payment,
                "wc_currency": wc_payload.get('currency', 'INR'),
            },
        }

        return normalised

    @classmethod
    def ingest_order(cls, tenant, wc_payload: dict, raw_body: bytes = None, signature: str = None) -> dict:
        """
        Main entry point for WooCommerce webhook ingestion.
        Returns {"success": True, "order_id": ...} or {"success": False, "error": ...}
        """
        # Verify signature if provided
        if signature and raw_body:
            if not cls.verify_signature(tenant, raw_body, signature):
                return {"success": False, "error": "Invalid signature"}

        try:
            normalised = cls.normalise_payload(wc_payload, tenant)
            order = OrderFactory.create_from_payload(
                tenant=tenant,
                payload=normalised,
                channel=OrderChannel.WEBSITE,
                fulfilment_type=FulfilmentType.SELF_SHIP,
                validate_token=False,
            )
            return {
                "success": True,
                "order_id": str(order.id),
                "order_number": order.order_number,
            }
        except Exception as e:
            logger.exception(f"Error ingesting WooCommerce order: {e}")
            return {"success": False, "error": str(e)}
