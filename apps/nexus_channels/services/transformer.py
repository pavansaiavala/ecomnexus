"""
Data transformation layer.

Converts between Nexus canonical shapes and channel-specific payloads.
"""
from __future__ import annotations

import logging
from datetime import datetime
from decimal import Decimal
from typing import Any, Dict, List, Optional

from apps.nexus_channels.adapters.base import (
    ChannelAddress,
    ChannelCustomer,
    ChannelFulfillment,
    ChannelInventoryUpdate,
    ChannelLineItem,
    ChannelOrder,
    ChannelPriceUpdate,
    ChannelProductPayload,
)
from apps.nexus_channels.models import ChannelCategoryMapping, ChannelPricingRule
from apps.nexus_channels.schemas import (
    UnifiedFulfillment,
    UnifiedInventoryUpdate,
    UnifiedOrder,
    UnifiedProduct,
)

logger = logging.getLogger(__name__)


class ProductTransformer:
    """Transform UnifiedProduct → channel-specific payload."""

    @staticmethod
    def to_channel_payload(
        product: UnifiedProduct,
        channel_code: str,
        category_mapping: Optional[ChannelCategoryMapping] = None,
    ) -> ChannelProductPayload:
        """Convert unified product to channel payload."""
        # Use first variant's price if no base pricing
        first_variant = product.variants[0] if product.variants else None
        price_paise = product.pricing.mrp_paise
        if first_variant and first_variant.price_paise:
            price_paise = first_variant.price_paise

        category_id = None
        if category_mapping:
            category_id = category_mapping.channel_category_id
        elif product.category_mappings:
            # Fallback to schema-level mapping
            category_id = getattr(product.category_mappings, channel_code.lower(), None)

        return ChannelProductPayload(
            channel_sku=product.sku,
            name=product.name,
            description=product.description,
            price_paise=price_paise,
            compare_price_paise=first_variant.compare_price_paise if first_variant else None,
            images=product.images[:10],  # Most channels limit images
            attributes=product.attributes,
            inventory_qty=product.inventory.get('total', 0) if product.inventory else None,
            category_id=category_id,
            channel_metadata={
                'brand': product.brand,
                'hsn_code': product.compliance.hsn_code,
                'gst_rate': str(product.compliance.gst_rate) if product.compliance.gst_rate else None,
            },
        )


class OrderTransformer:
    """Transform channel webhook payloads → ChannelOrder dataclass."""

    @staticmethod
    def from_unified_schema(order: UnifiedOrder) -> ChannelOrder:
        """Convert Pydantic UnifiedOrder → ChannelOrder dataclass."""
        line_items = [
            ChannelLineItem(
                channel_sku=item.sku,
                name=item.name or item.sku,
                quantity=item.quantity,
                unit_price_paise=item.unit_price_paise,
                tax_paise=item.tax_paise,
                discount_paise=item.discount_paise,
            )
            for item in order.line_items
        ]

        return ChannelOrder(
            channel_order_id=order.channel_order_id,
            order_number=order.order_number or order.channel_order_id,
            placed_at=order.created_at or datetime.utcnow(),
            customer=ChannelCustomer(
                channel_customer_id=order.customer.channel_customer_id,
                name=order.customer.name,
                email=order.customer.email,
                phone=order.customer.phone,
            ),
            line_items=line_items,
            shipping_address=ChannelAddress(
                name=order.shipping_address.name,
                line1=order.shipping_address.line1,
                city=order.shipping_address.city,
                state=order.shipping_address.state,
                pincode=order.shipping_address.pincode,
                country=order.shipping_address.country,
                line2=order.shipping_address.line2,
                phone=order.shipping_address.phone,
                email=order.shipping_address.email,
            ),
            billing_address=ChannelAddress(
                name=order.billing_address.name,
                line1=order.billing_address.line1,
                city=order.billing_address.city,
                state=order.billing_address.state,
                pincode=order.billing_address.pincode,
                country=order.billing_address.country,
                line2=order.billing_address.line2,
                phone=order.billing_address.phone,
                email=order.billing_address.email,
            ),
            payment_method=order.payment.method.value if hasattr(order.payment.method, 'value') else str(order.payment.method),
            payment_status=order.payment.status,
            subtotal_paise=order.totals.subtotal_paise,
            shipping_paise=order.totals.shipping_paise,
            tax_paise=order.totals.tax_paise,
            discount_paise=order.totals.discount_paise,
            grand_total_paise=order.totals.total_paise,
            channel_fulfillment=order.channel_metadata.get('fulfillment_type', 'SELLER_FULFILLED'),
            channel_metadata=order.channel_metadata,
            raw_payload=order.raw_payload or {},
        )


class InventoryTransformer:
    """Transform stock data → ChannelInventoryUpdate."""

    @staticmethod
    def from_stock_balance(
        sku: str,
        warehouse_id: str,
        qty_available: int,
        price_paise: Optional[int] = None,
    ) -> ChannelInventoryUpdate:
        return ChannelInventoryUpdate(
            channel_sku=sku,
            available_qty=max(0, qty_available),
            warehouse_code=warehouse_id,
            price_paise=price_paise,
        )

    @staticmethod
    def apply_safety_stock(
        update: ChannelInventoryUpdate,
        safety_stock: int = 0,
        max_qty_push: Optional[int] = None,
    ) -> ChannelInventoryUpdate:
        """Apply inventory rules to calculated available qty."""
        available = max(0, update.available_qty - safety_stock)
        if max_qty_push is not None:
            available = min(available, max_qty_push)
        return ChannelInventoryUpdate(
            channel_sku=update.channel_sku,
            available_qty=available,
            warehouse_code=update.warehouse_code,
            price_paise=update.price_paise,
        )


class PricingTransformer:
    """Apply channel commission + markup rules to base prices."""

    @staticmethod
    def calculate_channel_price(
        base_price_paise: int,
        channel_code: str,
        product_id: Optional[str] = None,
        variant_id: Optional[str] = None,
        tenant=None,
    ) -> int:
        """
        Find the most specific pricing rule and apply it.
        Priority: (product, variant) → product → variant → global
        """
        rules = ChannelPricingRule.objects.filter(
            tenant=tenant,
            channel_code=channel_code,
            is_active=True,
        )

        # Try most specific first
        rule = None
        if variant_id and product_id:
            rule = rules.filter(variant_id=variant_id, product_id=product_id).first()
        if not rule and variant_id:
            rule = rules.filter(variant_id=variant_id, product_id__isnull=True).first()
        if not rule and product_id:
            rule = rules.filter(product_id=product_id, variant_id__isnull=True).first()
        if not rule:
            rule = rules.filter(product_id__isnull=True, variant_id__isnull=True).first()

        if rule:
            return rule.calculate_channel_price(base_price_paise)

        # No rule found — return base price
        return base_price_paise

    @staticmethod
    def build_price_update(
        sku: str,
        base_price_paise: int,
        channel_code: str,
        product_id: Optional[str] = None,
        variant_id: Optional[str] = None,
        tenant=None,
    ) -> ChannelPriceUpdate:
        channel_price = PricingTransformer.calculate_channel_price(
            base_price_paise, channel_code, product_id, variant_id, tenant
        )
        return ChannelPriceUpdate(
            channel_sku=sku,
            price_paise=channel_price,
        )
