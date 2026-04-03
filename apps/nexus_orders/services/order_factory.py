from django.db import transaction
from django.shortcuts import get_object_or_404

from apps.nexus_core.models import TenantSettings
from apps.nexus_orders.models import (
    CommChannel,
    FulfilmentType,
    Order,
    OrderLineItem,
    OrderStatus,
)

from .checkout_intelligence import CheckoutIntelligence
from .inventory_service import InsufficientStockError, InventoryService


class OrderFactory:
    """
    Central order creation service.
    All order creation goes through here regardless of channel.
    """

    @classmethod
    @transaction.atomic
    def create_from_payload(
        cls,
        tenant,
        payload: dict,
        channel: str,
        fulfilment_type: str = FulfilmentType.SELF_SHIP,
        validate_token: bool = True,
        created_by=None,
    ) -> Order:
        """
        Payload structure:
        {
            "customer": {
                "phone": str (required),
                "email": str (optional),
                "name": str (optional)
            },
            "shipping_address": {
                "name": str, "phone": str, "line1": str, "line2": str,
                "city": str, "state": str, "state_code": str,
                "pincode": str, "country": str, "country_code": str
            },
            "items": [
                {
                    "sku": str,
                    "product_id": str (UUID),
                    "variant_id": str (UUID, optional),
                    "quantity": int,
                    "unit_price_paise": int,
                    "line_discount_paise": int (optional)
                }
            ],
            "payment_method": str (PaymentMethod choice),
            "comm_channel": str (CommChannel choice),
            "checkout_token": str (required if validate_token=True),
            "coupon_code": str (optional),
            "coupon_discount_paise": int (optional),
            "shipping_paise": int (optional),
            "operator_notes": str (optional),
            "external_order_id": str (optional, for marketplace orders),
            "tags": list (optional),
            "source_metadata": dict (optional),
        }
        """

        # 1. Validate checkout token (skip for internal/B2B/marketplace)
        token_data = None
        if validate_token:
            token_data = CheckoutIntelligence.validate_and_consume_token(
                payload['checkout_token'], str(tenant.id)
            )

        # 2. Upsert customer (phone-first lookup)
        customer = cls._upsert_customer(tenant, payload['customer'])

        # 3. Validate all items exist and have stock
        items_data = cls._validate_items(tenant, payload['items'])

        # 4. Create Order
        order = Order(
            tenant=tenant,
            customer=customer,
            channel=channel,
            fulfilment_type=fulfilment_type,
            shipping_address=payload['shipping_address'],
            billing_address=payload.get('billing_address'),
            payment_method=payload['payment_method'],
            comm_channel=payload.get('comm_channel', CommChannel.EMAIL_SMS),
            external_order_id=payload.get('external_order_id', ''),
            coupon_discount_paise=payload.get('coupon_discount_paise', 0),
            shipping_paise=payload.get('shipping_paise', 0),
            operator_notes=payload.get('operator_notes', ''),
            tags=payload.get('tags', []),
            source_metadata=payload.get('source_metadata', {}),
            status=OrderStatus.PENDING_PAYMENT,
            created_by=created_by,
        )

        # Set seller state from tenant settings
        order.seller_state_code = TenantSettings.get(
            tenant, 'seller_state_code', ''
        )
        order.buyer_state_code = (
            payload['shipping_address'].get('state_code', '')
        )

        # Set risk data from token if available
        if token_data:
            order.ai_risk_score = token_data.get('risk_score', 0)
            order.ai_risk_flags = token_data.get('risk_flags', [])
            order.checkout_token = payload.get('checkout_token', '')
            order.checkout_intelligence_response = token_data

        order.save()

        # 5. Create line items
        for item_data in items_data:
            OrderLineItem.objects.create(
                tenant=tenant,
                order=order,
                product=item_data['product'],
                variant=item_data.get('variant'),
                sku=item_data['sku'],
                product_name=item_data['product'].name,
                variant_name=item_data.get('variant_name', ''),
                hsn_code=item_data['product'].hsn_code,
                quantity=item_data['quantity'],
                unit_price_paise=item_data['unit_price_paise'],
                line_discount_paise=item_data.get('line_discount_paise', 0),
                cost_price_paise=item_data.get('cost_price_paise', 0),
                custom_spec=item_data.get('custom_spec', {}),
                created_by=created_by,
            )

        # 6. Calculate totals
        order.calculate_totals()

        # 7. Soft reserve inventory
        try:
            InventoryService.soft_reserve(order)
        except InsufficientStockError:
            # Hard delete the order — it was never confirmed, never had
            # inventory reserved (transaction rolled back), never invoiced.
            # Use _default_manager to bypass soft delete.
            Order._default_manager.filter(id=order.id).delete()
            raise

        # 8. Fire order_created signal
        from apps.nexus_orders.signals import order_created
        order_created.send(sender=Order, order=order)

        return order

    @classmethod
    def _upsert_customer(cls, tenant, customer_data: dict):
        """
        Phone-first customer lookup. Creates if not exists.
        Sets current tenant in threading.local before lookup to ensure
        NexusTenantManager scoping works in all contexts (views, Celery, tests).
        """
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_customers.models import Customer

        set_current_tenant(tenant)

        phone = customer_data.get('phone', '').strip()
        if not phone:
            raise ValueError("Customer phone is required.")

        name = customer_data.get('name', '')

        customer, created = Customer.objects.get_or_create(
            phone=phone,
            defaults={
                'tenant': tenant,
                'email': customer_data.get('email', ''),
                'name': name,
                'source_channel': customer_data.get('source_channel', 'WEBSITE'),
            }
        )
        return customer

    @classmethod
    def _validate_items(cls, tenant, items_payload: list) -> list:
        """
        Validates all items exist. Returns enriched item data.
        Raises ValueError if any item is invalid.
        """
        from apps.nexus_products.models import Product, ProductVariant

        validated = []
        for item in items_payload:
            product = get_object_or_404(
                Product, id=item['product_id'], tenant=tenant
            )
            variant = None
            if item.get('variant_id'):
                variant = get_object_or_404(
                    ProductVariant, id=item['variant_id'],
                    product=product
                )

            # Get cost price from product if available
            cost_price_paise = 0
            if hasattr(product, 'cost_price_paise'):
                cost_price_paise = product.cost_price_paise

            validated.append({
                'product': product,
                'variant': variant,
                'sku': variant.sku if variant else product.sku,
                'variant_name': str(variant) if variant else '',
                'quantity': item['quantity'],
                'unit_price_paise': item['unit_price_paise'],
                'line_discount_paise': item.get('line_discount_paise', 0),
                'cost_price_paise': cost_price_paise,
                'custom_spec': item.get('custom_spec', {}),
            })
        return validated
