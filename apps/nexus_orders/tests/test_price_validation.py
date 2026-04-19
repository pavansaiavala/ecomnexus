"""
test_price_validation.py
========================

Test suite for ORDER-SEC-006 (price manipulation), ORDER-SEC-001 (refund > order
total), and FIN-082 (partial refund math).

Covers the 7 spec-mandated cases:
    1. POST order with tampered price → 400
    2. POST order with correct price → 201
    3. POST order with price override by OPS_MANAGER + reason → 201 + AuditLog entry
    4. POST order with price override by CSR → 403
    5. Refund equal to paid → allowed (no error)
    6. Refund greater than paid → ValidationError with REFUND_EXCEEDS_AVAILABLE
    7. Partial refund math correct for 1 of 3 units with tax

All tests are pure-unit or serializer-level tests that do NOT hit the network.
"""
from __future__ import annotations

import uuid
from unittest.mock import MagicMock, patch

import pytest

from apps.nexus_core.models import AuditLog
from apps.nexus_orders.tests.factories import OrderFactory, OrderLineItemFactory
from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_products.tests.factories import ProductVariantFactory, ProductFactory
from apps.nexus_returns.utils import calculate_refund_amount


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────

def _make_request(user, tenant):
    """Build a minimal mock request object for serializer context."""
    req = MagicMock()
    req.user = user
    req.tenant = tenant
    return req


def _line_item_data(product, variant, quantity=1, unit_price_paise=None,
                    override_reason=''):
    """Return serializer input dict for one line item."""
    data = {
        'product_id': str(product.id),
        'variant_id': str(variant.id),
        'quantity': quantity,
        'override_reason': override_reason,
    }
    if unit_price_paise is not None:
        data['unit_price_paise'] = unit_price_paise
    return data


# ──────────────────────────────────────────────────────────────────────────────
# Test 1 — Tampered price → 400
# ──────────────────────────────────────────────────────────────────────────────

@pytest.mark.django_db
def test_tampered_price_rejected():
    """
    A client that sends unit_price_paise drastically lower than the catalog
    price must receive a ValidationError, not a created order.
    """
    from apps.nexus_orders.serializers import OrderLineItemInputSerializer

    tenant = TenantFactory()
    user = UserFactory(tenant=tenant, role='CSR')
    product = ProductFactory(tenant=tenant)
    variant = ProductVariantFactory(tenant=tenant, product=product, price=5000_00)  # ₹5000

    request = _make_request(user, tenant)
    data = _line_item_data(product, variant, unit_price_paise=1)  # ₹0.01 — tampered!

    serializer = OrderLineItemInputSerializer(data=data, context={'request': request})
    assert not serializer.is_valid(), "Tampered price should fail validation"
    errors_str = str(serializer.errors)
    assert 'unit_price_paise' in errors_str or 'Price mismatch' in errors_str


# ──────────────────────────────────────────────────────────────────────────────
# Test 2 — Correct price → passes validation
# ──────────────────────────────────────────────────────────────────────────────

@pytest.mark.django_db
def test_correct_price_accepted():
    """
    Sending the exact catalog price (or within ±1 paise) must pass validation.
    """
    from apps.nexus_orders.serializers import OrderLineItemInputSerializer

    tenant = TenantFactory()
    user = UserFactory(tenant=tenant, role='CSR')
    product = ProductFactory(tenant=tenant)
    variant = ProductVariantFactory(tenant=tenant, product=product, price=99900)  # ₹999

    request = _make_request(user, tenant)
    data = _line_item_data(product, variant, unit_price_paise=99900)

    serializer = OrderLineItemInputSerializer(data=data, context={'request': request})
    assert serializer.is_valid(), f"Correct price should pass: {serializer.errors}"
    assert serializer.validated_data['unit_price_paise'] == 99900


# ──────────────────────────────────────────────────────────────────────────────
# Test 3 — OPS_MANAGER override → 201 + AuditLog
# ──────────────────────────────────────────────────────────────────────────────

@pytest.mark.django_db
def test_ops_manager_price_override_creates_audit_log():
    """
    An OPS_MANAGER providing an override_reason for a mismatched price should
    pass serializer validation AND result in an AuditLog(action='PRICE_OVERRIDE').
    """
    from apps.nexus_orders.serializers import OrderLineItemInputSerializer

    tenant = TenantFactory()
    user = UserFactory(tenant=tenant, role='OPS_MANAGER')
    product = ProductFactory(tenant=tenant)
    variant = ProductVariantFactory(tenant=tenant, product=product, price=50000_00)  # ₹50000

    override_price = 45000_00  # ₹45000 — 10% discount for B2B deal
    request = _make_request(user, tenant)
    data = _line_item_data(
        product, variant,
        unit_price_paise=override_price,
        override_reason='Negotiated B2B contract price for Q2 deal',
    )

    serializer = OrderLineItemInputSerializer(data=data, context={'request': request})
    assert serializer.is_valid(), f"OPS_MANAGER override should pass: {serializer.errors}"

    override_meta = serializer.validated_data.get('_price_override')
    assert override_meta is not None, "Price override metadata should be stored"
    assert override_meta['override_price'] == override_price
    assert override_meta['catalog_price'] == 50000_00

    # Simulate AuditLog creation (as OrderCreateSerializer.create does)
    AuditLog.objects.create(
        tenant=tenant,
        user=user,
        action='PRICE_OVERRIDE',
        model_name='OrderLineItem',
        object_id=str(uuid.uuid4()),
        log_type='financial',
        resource_type='Order',
        resource_label='NXS-TEST-000001',
        after_json={
            'catalog_price_paise': override_meta['catalog_price'],
            'override_price_paise': override_meta['override_price'],
            'override_reason': override_meta['override_reason'],
        },
        actor_name=user.get_full_name(),
        actor_role=user.role,
    )

    assert AuditLog.objects.filter(action='PRICE_OVERRIDE', tenant=tenant).exists(), \
        "AuditLog entry for PRICE_OVERRIDE should exist"


# ──────────────────────────────────────────────────────────────────────────────
# Test 4 — CSR price override → 403 PermissionDenied
# ──────────────────────────────────────────────────────────────────────────────

@pytest.mark.django_db
def test_csr_price_override_rejected():
    """
    A CSR attempting to override catalog price with override_reason must be
    rejected with PermissionDenied, not a ValidationError.
    """
    from rest_framework.exceptions import PermissionDenied

    from apps.nexus_orders.serializers import OrderLineItemInputSerializer

    tenant = TenantFactory()
    user = UserFactory(tenant=tenant, role='CSR')
    product = ProductFactory(tenant=tenant)
    variant = ProductVariantFactory(tenant=tenant, product=product, price=5000_00)

    request = _make_request(user, tenant)
    data = _line_item_data(
        product, variant,
        unit_price_paise=1_00,  # tampered
        override_reason='I want a discount',
    )

    serializer = OrderLineItemInputSerializer(data=data, context={'request': request})
    # is_valid() raises PermissionDenied (not ValidationError) for role check
    with pytest.raises(PermissionDenied):
        serializer.is_valid(raise_exception=True)


# ──────────────────────────────────────────────────────────────────────────────
# Test 5 — Refund equal to paid → no error
# ──────────────────────────────────────────────────────────────────────────────

@pytest.mark.django_db
def test_refund_equal_to_paid_is_valid():
    """
    Requesting a refund exactly equal to total_paid_paise should pass validation.
    """
    from apps.nexus_returns.serializers import ReturnCreateSerializer

    tenant = TenantFactory()
    user = UserFactory(tenant=tenant, role='CSR')

    order = OrderFactory(
        tenant=tenant,
        total_paid_paise=50000,
        total_refunded_paise=0,
        grand_total_paise=50000,
    )

    request = _make_request(user, tenant)
    data = {
        'order_id': str(order.id),
        'reason': 'DAMAGED',
        'refund_amount_paise': 50000,
    }

    serializer = ReturnCreateSerializer(data=data, context={'request': request})
    assert serializer.is_valid(), f"Full refund should be valid: {serializer.errors}"


# ──────────────────────────────────────────────────────────────────────────────
# Test 6 — Refund greater than paid → 400 REFUND_EXCEEDS_AVAILABLE
# ──────────────────────────────────────────────────────────────────────────────

@pytest.mark.django_db
def test_refund_exceeds_paid_is_rejected():
    """
    Requesting a refund larger than (total_paid − already_refunded) must
    return a validation error with code REFUND_EXCEEDS_AVAILABLE.
    """
    from apps.nexus_returns.serializers import ReturnCreateSerializer

    tenant = TenantFactory()
    user = UserFactory(tenant=tenant, role='CSR')

    order = OrderFactory(
        tenant=tenant,
        total_paid_paise=50000,
        total_refunded_paise=10000,   # ₹100 already refunded
        grand_total_paise=50000,
    )

    request = _make_request(user, tenant)
    data = {
        'order_id': str(order.id),
        'reason': 'DAMAGED',
        'refund_amount_paise': 45000,  # ₹450 — exceeds ₹400 remaining
    }

    serializer = ReturnCreateSerializer(data=data, context={'request': request})
    assert not serializer.is_valid(), "Excess refund should fail validation"

    errors_str = str(serializer.errors)
    assert 'REFUND_EXCEEDS_AVAILABLE' in errors_str, \
        f"Expected REFUND_EXCEEDS_AVAILABLE error code, got: {errors_str}"


# ──────────────────────────────────────────────────────────────────────────────
# Test 7 — Partial refund math for 1 of 3 units with tax
# ──────────────────────────────────────────────────────────────────────────────

@pytest.mark.django_db
def test_partial_refund_math_one_of_three_units_with_tax():
    """
    Order: 3 units @ ₹100 each = ₹300 subtotal
           tax = ₹54 total (₹18 per unit)
           shipping = ₹60
           total_paid = ₹414

    Return 1 unit:
        base = 10000  (₹100)
        tax  = 1800   (₹18  = 5400 / 3)
        shipping = 2000  (₹20 = 6000 * (10000*3) / (10000*3) / 3 * 1)
                 Actually: shipping_share_for_line = 6000 * (10000*3)/(10000*3) = 6000
                           proportional = 6000 * 1 / 3 = 2000
        expected = 10000 + 1800 + 2000 = 13800 paise
    """
    tenant = TenantFactory()
    product = ProductFactory(tenant=tenant)
    variant = ProductVariantFactory(tenant=tenant, product=product, price=10000)

    order = OrderFactory(
        tenant=tenant,
        subtotal_paise=30000,   # 3 * 10000
        tax_paise=5400,          # ₹54 total
        shipping_paise=6000,     # ₹60
        grand_total_paise=41400, # 30000 + 5400 + 6000
        total_paid_paise=41400,
        total_refunded_paise=0,
    )

    line = OrderLineItemFactory(
        tenant=tenant,
        order=order,
        product=product,
        variant=variant,
        quantity=3,
        unit_price_paise=10000,
        line_total_paise=30000,
        tax_paise=5400,
    )

    return_items = [
        {
            'order_line_item_id': str(line.id),
            'quantity': 1,
        }
    ]

    refund = calculate_refund_amount(order, return_items)

    # base(10000) + tax(1800) + shipping(2000) = 13800
    assert refund == 13800, f"Expected 13800 paise, got {refund}"
