"""
WixIngest — Wix orders/create webhook adapter.
Follows the exact ShopifyIngest pattern.

Wix Webhook Signature:
  X-Wix-Signature header, HMAC-SHA256, HEX encoded
"""

import hashlib
import hmac
import logging

from apps.nexus_core.models import TenantSettings
from apps.nexus_orders.models import (
    CommChannel,
    FulfilmentType,
    OrderChannel,
    PaymentMethod,
)
from apps.nexus_orders.services.order_factory import OrderFactory

logger = logging.getLogger(__name__)


class WixIngest:
    """
    Receives Wix webhook: order.created, order.updated.
    Verifies X-Wix-Signature HMAC (SHA256, secret from TenantSettings).
    Normalises Wix payload to OrderFactory payload format.
    Calls OrderFactory.create_from_payload(validate_token=False).
    """

    PAYMENT_MAP = {
        'online': PaymentMethod.CARD,
        'offline': PaymentMethod.COD,
        'cash': PaymentMethod.COD,
        'credit_card': PaymentMethod.CARD,
        'debit_card': PaymentMethod.CARD,
        'netbanking': PaymentMethod.NET_BANKING,
        'wallet': PaymentMethod.WALLET,
        'upi': PaymentMethod.UPI,
        'paytm': PaymentMethod.UPI,
        'phonepe': PaymentMethod.UPI,
        'razorpay': PaymentMethod.UPI,
        'paypal': PaymentMethod.CARD,
        'stripe': PaymentMethod.CARD,
    }

    @classmethod
    def verify_signature(
        cls,
        tenant,
        payload_bytes: bytes,
        signature: str,
    ) -> bool:
        """
        Verify Wix HMAC-SHA256.
        Secret stored in TenantSettings 'wix_webhook_secret'.
        """
        secret = TenantSettings.get(tenant, 'wix_webhook_secret', '')
        if not secret:
            logger.warning('No wix_webhook_secret for tenant %s', tenant.id)
            return False

        expected = hmac.new(
            secret.encode('utf-8'),
            payload_bytes,
            hashlib.sha256,
        ).hexdigest()
        return hmac.compare_digest(expected, signature)

    @classmethod
    def normalise_payload(cls, wix_payload: dict, tenant) -> dict:
        """
        Map Wix order format to Nexus OrderFactory payload format.

        Wix payload structure:
        {
            'order': {
                'id': 'order-id',
                'number': '10001',
                'createdDate': '2024-01-15T10:30:00Z',
                'buyer': {
                    'firstName': 'John',
                    'lastName': 'Doe',
                    'email': 'john@example.com',
                    'phone': '+1234567890',
                },
                'shippingInfo': {
                    'shipmentDetails': {
                        'firstName': 'John',
                        'lastName': 'Doe',
                        'phone': '+1234567890',
                        'address': {
                            'fullAddress': {...},
                            'city': '...',
                            'country': '...',
                        },
                    },
                },
                'lineItems': [...],
                'totals': {
                    'subtotal': {'amount': '100.00'},
                    'total': {'amount': '110.00'},
                    'shipping': {'amount': '10.00'},
                    'discount': {'amount': '0.00'},
                },
                'paymentStatus': 'PAID',
                'fulfillmentStatus': 'PENDING',
            },
            'event': 'order.created',
        }
        """
        order = wix_payload.get('order', wix_payload)

        buyer = order.get('buyer', {})
        shipping_info = order.get('shippingInfo', {})
        shipment_details = shipping_info.get('shipmentDetails', {})
        address = shipment_details.get('address', {})
        full_address = address.get('fullAddress', {})
        street_address = full_address.get('streetAddress', {})

        # Build shipping address
        shipping_address = {
            'name': (
                f"{shipment_details.get('firstName', '')} "
                f"{shipment_details.get('lastName', '')}"
            ).strip() or f"{buyer.get('firstName', '')} {buyer.get('lastName', '')}".strip(),
            'phone': (
                shipment_details.get('phone', '') or
                buyer.get('phone', '')
            ),
            'line1': street_address.get('number', ''),
            'line2': street_address.get('name', ''),
            'city': full_address.get('city', ''),
            'state': full_address.get('subdivision', ''),
            'state_code': full_address.get('subdivisionCode', ''),
            'pincode': full_address.get('postalCode', ''),
            'country': full_address.get('country', ''),
            'country_code': full_address.get('countryCode', ''),
        }

        # Build customer data
        customer_data = {
            'phone': buyer.get('phone', ''),
            'email': buyer.get('email', ''),
            'name': f"{buyer.get('firstName', '')} {buyer.get('lastName', '')}".strip(),
        }

        # Map payment method
        payment_method = order.get('paymentMethod', '')
        if isinstance(payment_method, str):
            payment_method = payment_method.lower()
        else:
            # Handle object payment method
            payment_method = str(payment_method).lower()

        payment_method = cls.PAYMENT_MAP.get(payment_method, PaymentMethod.PREPAID)

        # Process line items
        items = []
        for line_item in order.get('lineItems', []):
            catalog_ref = line_item.get('catalogReference', {})
            product_id = catalog_ref.get('catalogItemId', '')
            variant_id = line_item.get('variantId', '')

            # Get price from line item
            price_data = line_item.get('price', {})
            unit_price = float(price_data.get('amount', '0') or 0)

            # Calculate line discount
            discount_data = line_item.get('discount', {})
            line_discount = float(discount_data.get('amount', '0') or 0)

            items.append({
                'sku': product_id,  # Use product ID as SKU for lookup
                'product_id': None,  # Resolved by OrderFactory via SKU
                'variant_id': None,
                'quantity': int(line_item.get('quantity', 1)),
                'unit_price_paise': int(unit_price * 100),
                'line_discount_paise': int(line_discount * 100),
            })

        # Get totals
        totals = order.get('totals', {})
        shipping_total = float(totals.get('shipping', {}).get('amount', '0') or 0)
        discount_total = float(totals.get('discount', {}).get('amount', '0') or 0)

        return {
            'customer': customer_data,
            'shipping_address': shipping_address,
            'items': items,
            'payment_method': payment_method,
            'comm_channel': CommChannel.EMAIL_SMS,
            'coupon_discount_paise': int(discount_total * 100),
            'shipping_paise': int(shipping_total * 100),
            'external_order_id': str(order.get('number', order.get('id', ''))),
            'source_metadata': {
                'platform': 'WIX',
                'wix_order_id': order.get('id', ''),
                'wix_order_number': order.get('number', ''),
                'wix_status': order.get('fulfillmentStatus', ''),
                'wix_payment_status': order.get('paymentStatus', ''),
            },
        }

    @classmethod
    def ingest_order(
        cls,
        tenant,
        wix_payload: dict,
        raw_body: bytes = None,
        signature: str = None,
    ) -> dict:
        """
        Main entry point for Wix webhook ingestion.
        Returns {"success": True, "order_id": ..., "order_number": ...}
        or {"success": False, "error": ...}
        """
        # Verify signature if provided
        if signature and raw_body:
            if not cls.verify_signature(tenant, raw_body, signature):
                logger.warning('Wix HMAC invalid for tenant %s', tenant.id)
                return {'success': False, 'error': 'Invalid Wix webhook signature'}

        try:
            normalised = cls.normalise_payload(wix_payload, tenant)
            order = OrderFactory.create_from_payload(
                tenant=tenant,
                payload=normalised,
                channel=OrderChannel.WEBSITE,
                fulfilment_type=FulfilmentType.SELF_SHIP,
                validate_token=False,
            )
            logger.info(
                'Wix order ingested: %s → %s',
                wix_payload.get('order', wix_payload).get('number'),
                order.order_number
            )
            return {
                'success': True,
                'order_id': str(order.id),
                'order_number': order.order_number,
            }
        except Exception as exc:
            logger.exception('WixIngest.ingest_order failed: %s', exc)
            return {'success': False, 'error': str(exc)}

    @classmethod
    def ingest_order_update(
        cls,
        tenant,
        wix_payload: dict,
        raw_body: bytes = None,
        signature: str = None,
    ) -> dict:
        """
        Handle order update webhooks from Wix.
        Returns {"success": True, "order_id": ...} or {"success": False, "error": ...}
        """
        from apps.nexus_orders.models import Order

        # Verify signature if provided
        if signature and raw_body:
            if not cls.verify_signature(tenant, raw_body, signature):
                return {'success': False, 'error': 'Invalid Wix webhook signature'}

        order = wix_payload.get('order', wix_payload)
        wix_order_id = order.get('id', '')
        wix_order_number = order.get('number', '')

        # Find existing Nexus order
        nexus_order = Order.objects.filter(
            tenant=tenant,
            external_order_id=wix_order_number,
            source_metadata__wix_order_id=wix_order_id,
        ).first()

        if not nexus_order:
            # Order doesn't exist, treat as new order
            return cls.ingest_order(tenant, wix_payload, raw_body, signature)

        # Update existing order status based on Wix status
        wix_status = order.get('fulfillmentStatus', '')
        status_map = {
            'PENDING': 'CONFIRMED',
            'ACCEPTED': 'CONFIRMED',
            'PROCESSING': 'PROCESSING',
            'READY_FOR_SHIPPING': 'PACKED',
            'SHIPPED': 'SHIPPED',
            'DELIVERED': 'DELIVERED',
            'CANCELLED': 'CANCELLED',
            'REFUNDED': 'CANCELLED',
        }

        new_status = status_map.get(wix_status)
        if new_status and new_status != nexus_order.status:
            try:
                nexus_order.transition_to(new_status)
                logger.info(
                    'Wix order %s status updated: %s → %s',
                    wix_order_number, nexus_order.status, new_status
                )
            except Exception as exc:
                logger.warning(
                    'Failed to update order %s status: %s',
                    wix_order_number, exc
                )

        return {
            'success': True,
            'order_id': str(nexus_order.id),
            'order_number': nexus_order.order_number,
        }
