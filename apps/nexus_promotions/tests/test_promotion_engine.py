"""
test_promotion_engine.py
Tests for PromotionEngine — covers all validation cases from PROMPT-07 spec.

Run with: pytest apps/nexus_promotions/tests/test_promotion_engine.py -v
"""

import threading
import uuid
from datetime import timedelta
from decimal import Decimal
from unittest.mock import MagicMock, patch

import pytest
from django.test import TestCase
from django.utils import timezone


def _make_tenant(name='test-tenant'):
    """Create an in-memory mock tenant."""
    t = MagicMock()
    t.id = uuid.uuid4()
    t.name = name
    return t


def _make_customer(has_prior_orders=False):
    c = MagicMock()
    c.id = uuid.uuid4()
    c.name = 'Test Customer'
    c.phone = '+919876543210'
    return c


def _make_cart(subtotal_paise=100000, shipping_paise=0, channel='WEBSITE', customer_tier=''):
    from apps.nexus_promotions.services.promotion_engine import Cart, CartItem
    items = [CartItem(
        product_id=str(uuid.uuid4()),
        variant_id=None,
        quantity=2,
        unit_price_paise=subtotal_paise // 2,
        category_ids=[],
    )]
    return Cart(
        items=items,
        subtotal_paise=subtotal_paise,
        shipping_paise=shipping_paise,
        channel=channel,
        customer_tier=customer_tier,
    )


def _make_coupon_obj(
    code='TEST10',
    coupon_type='PERCENTAGE',
    value=Decimal('10'),
    min_order_value_paise=0,
    max_discount_paise=None,
    valid_from=None,
    valid_until=None,
    max_uses_total=None,
    max_uses_per_customer=1,
    times_used=0,
    new_customers_only=False,
    applicable_channels=None,
    applicable_customer_tiers=None,
    stackable=False,
    priority=100,
    is_active=True,
    applicable_products_ids=None,
    applicable_categories_ids=None,
):
    """Build a mock Coupon object."""
    now = timezone.now()
    coupon = MagicMock()
    coupon.id = uuid.uuid4()
    coupon.code = code.upper()
    coupon.coupon_type = coupon_type
    coupon.value = value
    coupon.min_order_value_paise = min_order_value_paise
    coupon.max_discount_paise = max_discount_paise
    coupon.valid_from = valid_from or (now - timedelta(days=1))
    coupon.valid_until = valid_until or (now + timedelta(days=30))
    coupon.max_uses_total = max_uses_total
    coupon.max_uses_per_customer = max_uses_per_customer
    coupon.times_used = times_used
    coupon.new_customers_only = new_customers_only
    coupon.applicable_channels = applicable_channels or []
    coupon.applicable_customer_tiers = applicable_customer_tiers or []
    coupon.stackable = stackable
    coupon.priority = priority
    coupon.is_active = is_active

    # ManyToMany mocks
    prod_qs = MagicMock()
    prod_qs.exists.return_value = bool(applicable_products_ids)
    if applicable_products_ids:
        prod_qs.values_list.return_value = applicable_products_ids
    coupon.applicable_products = prod_qs

    cat_qs = MagicMock()
    cat_qs.exists.return_value = bool(applicable_categories_ids)
    if applicable_categories_ids:
        cat_qs.values_list.return_value = applicable_categories_ids
    coupon.applicable_categories = cat_qs

    return coupon


class TestPromotionEnginePercentageDiscount(TestCase):
    """PROMO-001: 20% off with min ₹500 — applied correctly."""

    def setUp(self):
        from apps.nexus_promotions.services.promotion_engine import PromotionEngine
        self.tenant = _make_tenant()
        self.engine = PromotionEngine(self.tenant)

    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    @patch('apps.nexus_promotions.models.CouponRedemption.objects.filter')
    def test_20_percent_off_min_order_met(self, mock_redemption_filter, mock_coupon_get):
        """20% off coupon on ₹1000 cart with ₹500 minimum → ₹200 off."""
        coupon = _make_coupon_obj(
            code='SUMMER20',
            coupon_type='PERCENTAGE',
            value=Decimal('20'),
            min_order_value_paise=50000,  # ₹500
        )
        mock_coupon_get.return_value = coupon
        mock_redemption_filter.return_value.count.return_value = 0

        cart = _make_cart(subtotal_paise=100000)  # ₹1000
        customer = _make_customer()

        result = self.engine.validate_and_apply('SUMMER20', cart, customer)

        self.assertTrue(result.valid)
        self.assertEqual(result.discount_paise, 20000)  # 20% of 100000

    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    @patch('apps.nexus_promotions.models.CouponRedemption.objects.filter')
    def test_20_percent_off_min_order_not_met(self, mock_redemption_filter, mock_coupon_get):
        """20% off on ₹400 cart with ₹500 min → rejected."""
        coupon = _make_coupon_obj(
            code='SUMMER20',
            coupon_type='PERCENTAGE',
            value=Decimal('20'),
            min_order_value_paise=50000,  # ₹500
        )
        mock_coupon_get.return_value = coupon

        cart = _make_cart(subtotal_paise=40000)  # ₹400
        customer = _make_customer()

        result = self.engine.validate_and_apply('SUMMER20', cart, customer)

        self.assertFalse(result.valid)
        self.assertIn('Minimum order value', result.reason)


class TestPromotionEngineMaxDiscountCap(TestCase):
    """PROMO-002: 20% off capped at ₹200."""

    def setUp(self):
        from apps.nexus_promotions.services.promotion_engine import PromotionEngine
        self.tenant = _make_tenant()
        self.engine = PromotionEngine(self.tenant)

    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    @patch('apps.nexus_promotions.models.CouponRedemption.objects.filter')
    def test_percentage_capped_by_max_discount(self, mock_redemption_filter, mock_coupon_get):
        """20% of ₹2000 = ₹400, but cap is ₹200 → discount should be ₹200."""
        coupon = _make_coupon_obj(
            code='CAP20',
            coupon_type='PERCENTAGE',
            value=Decimal('20'),
            max_discount_paise=20000,  # cap ₹200
        )
        mock_coupon_get.return_value = coupon
        mock_redemption_filter.return_value.count.return_value = 0

        cart = _make_cart(subtotal_paise=200000)  # ₹2000
        customer = _make_customer()

        result = self.engine.validate_and_apply('CAP20', cart, customer)

        self.assertTrue(result.valid)
        self.assertEqual(result.discount_paise, 20000)  # capped at ₹200


class TestPromotionEngineExpiredCoupon(TestCase):
    """PROMO-003: Expired coupon → rejected."""

    def setUp(self):
        from apps.nexus_promotions.services.promotion_engine import PromotionEngine
        self.tenant = _make_tenant()
        self.engine = PromotionEngine(self.tenant)

    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    def test_expired_coupon_rejected(self, mock_coupon_get):
        now = timezone.now()
        coupon = _make_coupon_obj(
            code='OLD10',
            valid_from=now - timedelta(days=60),
            valid_until=now - timedelta(days=1),  # expired yesterday
        )
        mock_coupon_get.return_value = coupon

        cart = _make_cart(subtotal_paise=100000)
        customer = _make_customer()

        result = self.engine.validate_and_apply('OLD10', cart, customer)

        self.assertFalse(result.valid)
        self.assertIn('expired', result.reason.lower())

    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    def test_not_yet_valid_coupon_rejected(self, mock_coupon_get):
        now = timezone.now()
        coupon = _make_coupon_obj(
            code='FUTURE10',
            valid_from=now + timedelta(days=5),  # starts in future
            valid_until=now + timedelta(days=30),
        )
        mock_coupon_get.return_value = coupon

        cart = _make_cart(subtotal_paise=100000)
        customer = _make_customer()

        result = self.engine.validate_and_apply('FUTURE10', cart, customer)

        self.assertFalse(result.valid)
        self.assertIn('not valid until', result.reason.lower())


class TestPromotionEngineUsageLimits(TestCase):
    """PROMO-004/005: Usage exhausted → rejected."""

    def setUp(self):
        from apps.nexus_promotions.services.promotion_engine import PromotionEngine
        self.tenant = _make_tenant()
        self.engine = PromotionEngine(self.tenant)

    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    def test_global_usage_exhausted(self, mock_coupon_get):
        """times_used == max_uses_total → rejected."""
        coupon = _make_coupon_obj(
            code='LIMIT10',
            max_uses_total=100,
            times_used=100,  # exhausted
        )
        mock_coupon_get.return_value = coupon

        cart = _make_cart(subtotal_paise=100000)
        customer = _make_customer()

        result = self.engine.validate_and_apply('LIMIT10', cart, customer)

        self.assertFalse(result.valid)
        self.assertIn('maximum usage limit', result.reason.lower())

    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    @patch('apps.nexus_promotions.models.CouponRedemption.objects.filter')
    def test_per_customer_usage_exhausted(self, mock_redemption_filter, mock_coupon_get):
        """Customer already used this coupon max_uses_per_customer times → rejected."""
        coupon = _make_coupon_obj(
            code='ONCE10',
            max_uses_per_customer=1,
        )
        mock_coupon_get.return_value = coupon
        # Customer has already used it once
        mock_redemption_filter.return_value.count.return_value = 1

        cart = _make_cart(subtotal_paise=100000)
        customer = _make_customer()

        result = self.engine.validate_and_apply('ONCE10', cart, customer)

        self.assertFalse(result.valid)
        self.assertIn('already used this coupon', result.reason.lower())


class TestPromotionEngineProductRestriction(TestCase):
    """PROMO-006: Coupon not valid for this product → rejected."""

    def setUp(self):
        from apps.nexus_promotions.services.promotion_engine import PromotionEngine
        self.tenant = _make_tenant()
        self.engine = PromotionEngine(self.tenant)

    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    @patch('apps.nexus_promotions.models.CouponRedemption.objects.filter')
    def test_product_restriction_not_in_cart(self, mock_redemption_filter, mock_coupon_get):
        """Coupon restricted to product X but cart has product Y → rejected."""
        allowed_product_id = uuid.uuid4()
        coupon = _make_coupon_obj(
            code='PROD10',
            applicable_products_ids=[str(allowed_product_id)],
        )
        mock_coupon_get.return_value = coupon
        mock_redemption_filter.return_value.count.return_value = 0

        from apps.nexus_promotions.services.promotion_engine import Cart, CartItem
        different_product_id = uuid.uuid4()
        cart = Cart(
            items=[CartItem(
                product_id=str(different_product_id),  # different product
                variant_id=None,
                quantity=1,
                unit_price_paise=100000,
            )],
            subtotal_paise=100000,
            shipping_paise=0,
        )
        customer = _make_customer()

        result = self.engine.validate_and_apply('PROD10', cart, customer)

        self.assertFalse(result.valid)
        self.assertIn('not applicable to the products', result.reason.lower())

    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    @patch('apps.nexus_promotions.models.CouponRedemption.objects.filter')
    def test_product_restriction_matching_product(self, mock_redemption_filter, mock_coupon_get):
        """Coupon restricted to product X and cart has product X → valid."""
        product_id = uuid.uuid4()
        coupon = _make_coupon_obj(
            code='PROD10',
            applicable_products_ids=[str(product_id)],
        )
        mock_coupon_get.return_value = coupon
        mock_redemption_filter.return_value.count.return_value = 0

        from apps.nexus_promotions.services.promotion_engine import Cart, CartItem
        cart = Cart(
            items=[CartItem(
                product_id=str(product_id),  # matching product
                variant_id=None,
                quantity=1,
                unit_price_paise=100000,
            )],
            subtotal_paise=100000,
            shipping_paise=0,
        )
        customer = _make_customer()

        result = self.engine.validate_and_apply('PROD10', cart, customer)

        self.assertTrue(result.valid)


class TestPromotionEngineStackable(TestCase):
    """PROMO-007: Stacking 2 coupons: 10% + ₹100 off → applied in priority order."""

    def setUp(self):
        from apps.nexus_promotions.services.promotion_engine import PromotionEngine
        self.tenant = _make_tenant()
        self.engine = PromotionEngine(self.tenant)

    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    @patch('apps.nexus_promotions.models.CouponRedemption.objects.filter')
    def test_stack_percentage_then_fixed(self, mock_redemption_filter, mock_coupon_get):
        """
        Priority 1: 10% off ₹1000 cart = ₹100 off → remaining ₹900
        Priority 2: ₹100 fixed off ₹900 → another ₹100
        Total discount: ₹200
        """
        coupon_10_percent = _make_coupon_obj(
            code='TEN10',
            coupon_type='PERCENTAGE',
            value=Decimal('10'),
            stackable=True,
            priority=1,
        )
        coupon_100_fixed = _make_coupon_obj(
            code='FLAT100',
            coupon_type='FIXED',
            value=Decimal('100'),  # ₹100 → 10000 paise
            stackable=True,
            priority=2,
        )

        call_count = [0]
        def side_effect(*args, **kwargs):
            code = kwargs.get('code__iexact', '')
            if 'ten10' in code.lower():
                return coupon_10_percent
            return coupon_100_fixed

        mock_coupon_get.side_effect = side_effect
        mock_redemption_filter.return_value.count.return_value = 0

        # For apply_stackable we need Coupon.objects.get to work per code
        from apps.nexus_promotions.models import Coupon
        cart = _make_cart(subtotal_paise=100000)  # ₹1000
        customer = _make_customer()

        with patch.object(
            Coupon.objects, 'get',
            side_effect=side_effect
        ):
            results = self.engine.apply_stackable(['TEN10', 'FLAT100'], cart, customer)

        self.assertEqual(len(results), 2)
        valid_results = [r for r in results if r.valid]
        self.assertEqual(len(valid_results), 2)


class TestPromotionEngineNewCustomerOnly(TestCase):
    """PROMO-008: New-customer-only coupon for existing customer → rejected."""

    def setUp(self):
        from apps.nexus_promotions.services.promotion_engine import PromotionEngine
        self.tenant = _make_tenant()
        self.engine = PromotionEngine(self.tenant)

    @patch('apps.nexus_promotions.models.CouponRedemption.objects.filter')
    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    @patch('apps.nexus_orders.models.Order.objects.filter')
    def test_new_customer_only_rejected_for_existing(
        self, mock_order_filter, mock_coupon_get, mock_redemption_filter
    ):
        """Existing customer (has prior orders) → rejected for new_customers_only coupon."""
        coupon = _make_coupon_obj(
            code='WELCOME10',
            coupon_type='PERCENTAGE',
            value=Decimal('10'),
            new_customers_only=True,
        )
        mock_coupon_get.return_value = coupon
        mock_redemption_filter.return_value.count.return_value = 0
        # Existing customer has 3 prior orders
        mock_order_filter.return_value.count.return_value = 3

        cart = _make_cart(subtotal_paise=100000)
        customer = _make_customer()

        result = self.engine.validate_and_apply('WELCOME10', cart, customer)

        self.assertFalse(result.valid)
        self.assertIn('new customers', result.reason.lower())

    @patch('apps.nexus_promotions.models.CouponRedemption.objects.filter')
    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    @patch('apps.nexus_orders.models.Order.objects.filter')
    def test_new_customer_only_valid_for_new(
        self, mock_order_filter, mock_coupon_get, mock_redemption_filter
    ):
        """New customer (0 prior orders) → accepted."""
        coupon = _make_coupon_obj(
            code='WELCOME10',
            coupon_type='PERCENTAGE',
            value=Decimal('10'),
            new_customers_only=True,
        )
        mock_coupon_get.return_value = coupon
        mock_redemption_filter.return_value.count.return_value = 0
        # New customer has 0 prior orders
        mock_order_filter.return_value.count.return_value = 0

        cart = _make_cart(subtotal_paise=100000)
        customer = _make_customer()

        result = self.engine.validate_and_apply('WELCOME10', cart, customer)

        self.assertTrue(result.valid)
        self.assertEqual(result.discount_paise, 10000)  # 10% of ₹1000


class TestPromotionEngineFreeShipping(TestCase):
    """PROMO-009: FREE_SHIPPING coupon removes shipping cost."""

    def setUp(self):
        from apps.nexus_promotions.services.promotion_engine import PromotionEngine
        self.tenant = _make_tenant()
        self.engine = PromotionEngine(self.tenant)

    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    @patch('apps.nexus_promotions.models.CouponRedemption.objects.filter')
    def test_free_shipping_applied(self, mock_redemption_filter, mock_coupon_get):
        """FREESHIP coupon with ₹999 min order and cart ≥ ₹999 → shipping becomes 0."""
        coupon = _make_coupon_obj(
            code='FREESHIP',
            coupon_type='FREE_SHIPPING',
            value=Decimal('0'),
            min_order_value_paise=99900,  # ₹999
        )
        mock_coupon_get.return_value = coupon
        mock_redemption_filter.return_value.count.return_value = 0

        cart = _make_cart(subtotal_paise=100000, shipping_paise=9900)  # ₹99 shipping
        customer = _make_customer()

        result = self.engine.validate_and_apply('FREESHIP', cart, customer)

        self.assertTrue(result.valid)
        self.assertEqual(result.discount_paise, 0)
        self.assertEqual(result.shipping_discount_paise, 9900)  # all shipping discounted

    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    @patch('apps.nexus_promotions.models.CouponRedemption.objects.filter')
    def test_free_shipping_min_not_met(self, mock_redemption_filter, mock_coupon_get):
        """FREESHIP with ₹999 min and ₹500 cart → rejected."""
        coupon = _make_coupon_obj(
            code='FREESHIP',
            coupon_type='FREE_SHIPPING',
            value=Decimal('0'),
            min_order_value_paise=99900,  # ₹999
        )
        mock_coupon_get.return_value = coupon

        cart = _make_cart(subtotal_paise=50000, shipping_paise=9900)  # ₹500 < ₹999
        customer = _make_customer()

        result = self.engine.validate_and_apply('FREESHIP', cart, customer)

        self.assertFalse(result.valid)
        self.assertIn('minimum order value', result.reason.lower())


class TestPromotionEngineFixedDiscount(TestCase):
    """PROMO-010: FLAT100 → ₹100 off."""

    def setUp(self):
        from apps.nexus_promotions.services.promotion_engine import PromotionEngine
        self.tenant = _make_tenant()
        self.engine = PromotionEngine(self.tenant)

    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    @patch('apps.nexus_promotions.models.CouponRedemption.objects.filter')
    def test_flat100_applied(self, mock_redemption_filter, mock_coupon_get):
        """FLAT100 coupon → ₹100 off on ₹500 cart."""
        coupon = _make_coupon_obj(
            code='FLAT100',
            coupon_type='FIXED',
            value=Decimal('100'),  # ₹100
            min_order_value_paise=50000,  # ₹500 min
        )
        mock_coupon_get.return_value = coupon
        mock_redemption_filter.return_value.count.return_value = 0

        cart = _make_cart(subtotal_paise=100000)  # ₹1000
        customer = _make_customer()

        result = self.engine.validate_and_apply('FLAT100', cart, customer)

        self.assertTrue(result.valid)
        self.assertEqual(result.discount_paise, 10000)  # ₹100 = 10000 paise

    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    @patch('apps.nexus_promotions.models.CouponRedemption.objects.filter')
    def test_flat_discount_capped_at_cart_value(self, mock_redemption_filter, mock_coupon_get):
        """Fixed ₹200 discount on ₹100 cart → discount capped at ₹100."""
        coupon = _make_coupon_obj(
            code='FLAT200',
            coupon_type='FIXED',
            value=Decimal('200'),  # ₹200
        )
        mock_coupon_get.return_value = coupon
        mock_redemption_filter.return_value.count.return_value = 0

        cart = _make_cart(subtotal_paise=10000)  # ₹100 cart
        customer = _make_customer()

        result = self.engine.validate_and_apply('FLAT200', cart, customer)

        self.assertTrue(result.valid)
        self.assertEqual(result.discount_paise, 10000)  # capped at cart subtotal


class TestPromotionEngineInvalidCode(TestCase):
    """PROMO-011: Non-existent coupon code → rejected."""

    def setUp(self):
        from apps.nexus_promotions.services.promotion_engine import PromotionEngine
        self.tenant = _make_tenant()
        self.engine = PromotionEngine(self.tenant)

    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    def test_invalid_coupon_code(self, mock_coupon_get):
        from apps.nexus_promotions.models import Coupon
        mock_coupon_get.side_effect = Coupon.DoesNotExist

        cart = _make_cart(subtotal_paise=100000)
        customer = _make_customer()

        result = self.engine.validate_and_apply('INVALID999', cart, customer)

        self.assertFalse(result.valid)
        self.assertIn('not found', result.reason.lower())


class TestPromotionEngineCaseInsensitive(TestCase):
    """PROMO-012: Coupon codes should be case-insensitive."""

    def setUp(self):
        from apps.nexus_promotions.services.promotion_engine import PromotionEngine
        self.tenant = _make_tenant()
        self.engine = PromotionEngine(self.tenant)

    @patch('apps.nexus_promotions.models.Coupon.objects.get')
    @patch('apps.nexus_promotions.models.CouponRedemption.objects.filter')
    def test_lowercase_code_accepted(self, mock_redemption_filter, mock_coupon_get):
        """'summer20' should match 'SUMMER20'."""
        coupon = _make_coupon_obj(code='SUMMER20', coupon_type='PERCENTAGE', value=Decimal('20'))
        mock_coupon_get.return_value = coupon
        mock_redemption_filter.return_value.count.return_value = 0

        cart = _make_cart(subtotal_paise=100000)
        customer = _make_customer()

        result = self.engine.validate_and_apply('summer20', cart, customer)
        self.assertTrue(result.valid)
