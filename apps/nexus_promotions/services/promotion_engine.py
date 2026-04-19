"""
promotion_engine.py
Core promotion/coupon validation and application service for Nexus OMS.
"""

import logging
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Optional

from django.db import transaction
from django.db.models import F
from django.utils import timezone

logger = logging.getLogger(__name__)


@dataclass
class CartItem:
    """Lightweight cart-item representation passed to PromotionEngine."""
    product_id: str
    variant_id: Optional[str]
    quantity: int
    unit_price_paise: int
    category_ids: list = field(default_factory=list)

    @property
    def line_total_paise(self) -> int:
        return self.unit_price_paise * self.quantity


@dataclass
class Cart:
    """
    Minimal cart object used by PromotionEngine.
    Caller should populate this from the order payload before calling engine.
    """
    items: list  # list[CartItem]
    subtotal_paise: int
    shipping_paise: int
    channel: str = ''
    customer_tier: str = ''

    @property
    def total_paise(self) -> int:
        return self.subtotal_paise + self.shipping_paise


@dataclass
class PromotionResult:
    """Result returned by validate_and_apply()."""
    valid: bool
    coupon_code: str
    discount_paise: int = 0
    shipping_discount_paise: int = 0
    reason: str = ''
    coupon_id: Optional[str] = None


class PromotionEngine:
    """
    Validates and applies coupon codes against a shopping cart.

    Usage:
        engine = PromotionEngine(tenant)
        result = engine.validate_and_apply('SUMMER20', cart, customer)
        if result.valid:
            order.coupon_discount_paise = result.discount_paise
    """

    def __init__(self, tenant):
        self.tenant = tenant

    # ── Public API ────────────────────────────────────────────────────────

    def validate_and_apply(
        self,
        coupon_code: str,
        cart: Cart,
        customer,
    ) -> PromotionResult:
        """
        Validate a coupon code against the given cart+customer context and
        compute the discount. Does NOT persist anything — caller must call
        record_redemption() after order creation.

        Returns PromotionResult(valid=False, reason=...) on any failure.
        """
        from apps.nexus_promotions.models import Coupon

        # 1. Lookup coupon — case-insensitive, tenant-scoped (initial lookup without lock)
        try:
            coupon = Coupon.objects.get(
                tenant=self.tenant,
                code__iexact=coupon_code,
                is_active=True,
            )
        except Coupon.DoesNotExist:
            return PromotionResult(
                valid=False,
                coupon_code=coupon_code,
                reason='Coupon code not found or inactive.',
            )

        # Wrap usage-limit validation + discount computation in a transaction with
        # SELECT FOR UPDATE to prevent race conditions where concurrent requests
        # simultaneously read times_used < max_uses_total and both proceed.
        with transaction.atomic():
            # Re-fetch the coupon row with a row-level lock so concurrent
            # requests serialize here and see each other's times_used increments.
            coupon = Coupon.objects.select_for_update().get(pk=coupon.pk)

            # 2. Date validity
            now = timezone.now()
            if now < coupon.valid_from:
                return PromotionResult(
                    valid=False,
                    coupon_code=coupon_code,
                    reason=f'Coupon is not valid until {coupon.valid_from.strftime("%d %b %Y")}.',
                )
            if now > coupon.valid_until:
                return PromotionResult(
                    valid=False,
                    coupon_code=coupon_code,
                    reason='Coupon has expired.',
                )

            # 3. Global usage limit (checked under lock to prevent over-redemption)
            if coupon.max_uses_total is not None and coupon.times_used >= coupon.max_uses_total:
                return PromotionResult(
                    valid=False,
                    coupon_code=coupon_code,
                    reason='Coupon has reached its maximum usage limit.',
                )

            # 4. Per-customer usage limit
            if customer is not None:
                from apps.nexus_promotions.models import CouponRedemption
                customer_uses = CouponRedemption.objects.filter(
                    coupon=coupon,
                    customer=customer,
                ).count()
                if customer_uses >= coupon.max_uses_per_customer:
                    return PromotionResult(
                        valid=False,
                        coupon_code=coupon_code,
                        reason='You have already used this coupon the maximum number of times.',
                    )

            # 5. Minimum order value
            if cart.subtotal_paise < coupon.min_order_value_paise:
                min_rupees = coupon.min_order_value_paise / 100
                return PromotionResult(
                    valid=False,
                    coupon_code=coupon_code,
                    reason=f'Minimum order value of ₹{min_rupees:.2f} required for this coupon.',
                )

            # 6. Applicable channels
            if coupon.applicable_channels and cart.channel:
                if cart.channel.upper() not in [ch.upper() for ch in coupon.applicable_channels]:
                    return PromotionResult(
                        valid=False,
                        coupon_code=coupon_code,
                        reason='Coupon is not valid for this sales channel.',
                    )

            # 7. Applicable customer tiers
            if coupon.applicable_customer_tiers and cart.customer_tier:
                if cart.customer_tier.upper() not in [
                    t.upper() for t in coupon.applicable_customer_tiers
                ]:
                    return PromotionResult(
                        valid=False,
                        coupon_code=coupon_code,
                        reason='Coupon is not valid for your customer tier.',
                    )

            # 8. Applicable products/categories restriction
            restriction_check = self._check_product_restrictions(coupon, cart)
            if restriction_check is not None:
                return restriction_check

            # 9. New customers only
            if coupon.new_customers_only and customer is not None:
                from apps.nexus_orders.models import Order
                prior_orders = Order.objects.filter(
                    tenant=self.tenant,
                    customer=customer,
                ).count()
                if prior_orders > 0:
                    return PromotionResult(
                        valid=False,
                        coupon_code=coupon_code,
                        reason='This coupon is only valid for new customers.',
                    )

            # 10. Compute discount
            discount_paise, shipping_discount_paise = self._compute_discount(coupon, cart)

            return PromotionResult(
                valid=True,
                coupon_code=coupon.code,  # normalised
                discount_paise=discount_paise,
                shipping_discount_paise=shipping_discount_paise,
                reason='Coupon applied successfully.',
                coupon_id=str(coupon.id),
            )

    def apply_stackable(
        self,
        codes: list,
        cart: Cart,
        customer,
    ) -> list:
        """
        Apply multiple coupon codes in priority order.
        Only stackable coupons are allowed to be combined.
        Deducts each discount from remaining cart value before next coupon.

        Returns list[PromotionResult].
        """
        from apps.nexus_promotions.models import Coupon

        results = []
        remaining_subtotal = cart.subtotal_paise

        # Fetch and sort all valid stackable coupons by priority
        coupons = []
        for code in codes:
            try:
                c = Coupon.objects.get(
                    tenant=self.tenant,
                    code__iexact=code,
                    is_active=True,
                    stackable=True,
                )
                coupons.append(c)
            except Coupon.DoesNotExist:
                results.append(PromotionResult(
                    valid=False,
                    coupon_code=code,
                    reason='Coupon not found, inactive, or not stackable.',
                ))

        # Sort by priority ascending (lower = applied first)
        coupons.sort(key=lambda c: c.priority)

        for coupon in coupons:
            adjusted_cart = Cart(
                items=cart.items,
                subtotal_paise=remaining_subtotal,
                shipping_paise=cart.shipping_paise,
                channel=cart.channel,
                customer_tier=cart.customer_tier,
            )
            result = self.validate_and_apply(coupon.code, adjusted_cart, customer)
            results.append(result)
            if result.valid:
                remaining_subtotal = max(0, remaining_subtotal - result.discount_paise)

        return results

    def record_redemption(
        self,
        coupon_code: str,
        customer,
        order,
        discount_paise: int,
    ):
        """
        Persist a CouponRedemption and atomically increment times_used.
        Call this AFTER the order has been saved.
        """
        from apps.nexus_promotions.models import Coupon, CouponRedemption

        with transaction.atomic():
            coupon = Coupon.objects.select_for_update().get(
                tenant=self.tenant,
                code__iexact=coupon_code,
            )

            CouponRedemption.objects.create(
                tenant=self.tenant,
                coupon=coupon,
                customer=customer,
                order=order,
                discount_applied_paise=discount_paise,
                created_by=None,
            )

            # Atomic increment — safe under concurrent requests
            Coupon.objects.filter(pk=coupon.pk).update(
                times_used=F('times_used') + 1
            )

    # ── Private helpers ───────────────────────────────────────────────────

    def _check_product_restrictions(
        self,
        coupon,
        cart: Cart,
    ) -> Optional[PromotionResult]:
        """
        If coupon has product/category restrictions, verify at least one cart
        item matches. Returns None if restriction passes, PromotionResult if not.
        """
        has_product_restriction = coupon.applicable_products.exists()
        has_category_restriction = coupon.applicable_categories.exists()

        if not has_product_restriction and not has_category_restriction:
            return None  # no restriction — valid for all products

        cart_product_ids = {str(item.product_id) for item in cart.items}
        cart_category_ids = set()
        for item in cart.items:
            cart_category_ids.update(str(cid) for cid in item.category_ids)

        if has_product_restriction:
            restricted_product_ids = set(
                str(pid) for pid in coupon.applicable_products.values_list('id', flat=True)
            )
            if cart_product_ids & restricted_product_ids:
                return None  # at least one matching product — pass

        if has_category_restriction:
            restricted_category_ids = set(
                str(cid) for cid in coupon.applicable_categories.values_list('id', flat=True)
            )
            if cart_category_ids & restricted_category_ids:
                return None  # at least one matching category — pass

        return PromotionResult(
            valid=False,
            coupon_code=coupon.code,
            reason='Coupon is not applicable to the products in your cart.',
        )

    def _compute_discount(self, coupon, cart: Cart) -> tuple:
        """
        Returns (discount_paise, shipping_discount_paise).
        """
        from apps.nexus_promotions.models import CouponType

        shipping_discount = 0

        if coupon.coupon_type == CouponType.PERCENTAGE:
            raw = int(cart.subtotal_paise * Decimal(str(coupon.value)) / Decimal('100'))
            if coupon.max_discount_paise is not None:
                raw = min(raw, coupon.max_discount_paise)
            discount = raw

        elif coupon.coupon_type == CouponType.FIXED:
            # coupon.value is already in paise (per model field docstring:
            # "value = 50000 means ₹500"). Do NOT multiply by 100.
            discount = min(int(coupon.value), cart.subtotal_paise)

        elif coupon.coupon_type == CouponType.FREE_SHIPPING:
            discount = 0
            shipping_discount = cart.shipping_paise

        elif coupon.coupon_type == CouponType.BUY_X_GET_Y:
            # Treat value as paise, same as FIXED. Proper cart-item-aware
            # BOGO is tracked as a follow-up (see PRODUCTION_PLAN.md Phase 6).
            discount = min(int(coupon.value), cart.subtotal_paise)

        else:
            discount = 0

        return max(0, discount), max(0, shipping_discount)
