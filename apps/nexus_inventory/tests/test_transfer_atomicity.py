"""
Tests for atomic warehouse-to-warehouse stock transfers.

Closes: INV-007 (non-atomic transfer), CHAOS-060-063 (concurrency)

Coverage:
  1. Normal transfer: both legs succeed, both balances updated, two ledger entries
  2. Simulated failure on second leg: full rollback, neither balance changes
  3. Insufficient source stock: raises InsufficientStockError, no changes
  4. Transfer to same warehouse: raises StockError
  5. Zero / negative qty: raises StockError
  6. Ledger entries reference the same transfer reference_id
  7. Ledger entries are OUTBOUND_TRANSFER and INBOUND_TRANSFER respectively
  8. SELECT FOR UPDATE prevents concurrent double-spend (tested via threading)
"""

import threading
import uuid
from unittest.mock import patch

import pytest
from django.db import transaction

from apps.nexus_inventory.services.stock_service import (
    InsufficientStockError,
    StockError,
    StockService,
)


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture
def tenant(db):
    from apps.nexus_core.tests.factories import TenantFactory
    return TenantFactory()


@pytest.fixture
def product(db, tenant):
    from apps.nexus_products.models import Product, ProductCategory
    cat, _ = ProductCategory.objects.get_or_create(
        tenant=tenant,
        name='Test Cat',
        defaults={'slug': f'test-cat-{uuid.uuid4().hex[:6]}'},
    )
    return Product.objects.create(
        tenant=tenant,
        name='Test Product',
        sku=f'SKU-{uuid.uuid4().hex[:8]}',
        category=cat,
    )


@pytest.fixture
def warehouses():
    return 'WH-A', 'WH-B'


def seed_balance(tenant, product, warehouse_id, qty_on_hand):
    """Helper: create or set a StockBalance row."""
    from apps.nexus_inventory.models import StockBalance
    balance, _ = StockBalance.objects.get_or_create(
        tenant=tenant,
        product=product,
        variant=None,
        warehouse_id=warehouse_id,
        defaults={
            'qty_on_hand': qty_on_hand,
            'qty_reserved': 0,
            'qty_incoming': 0,
            'qty_quarantine': 0,
        },
    )
    if not _:
        balance.qty_on_hand = qty_on_hand
        balance.save(update_fields=['qty_on_hand', 'updated_at'])
    return balance


def get_balance(tenant, product, warehouse_id):
    from apps.nexus_inventory.models import StockBalance
    try:
        return StockBalance.objects.get(
            tenant=tenant, product=product, variant=None, warehouse_id=warehouse_id
        )
    except StockBalance.DoesNotExist:
        return None


# ---------------------------------------------------------------------------
# Test 1: Normal successful transfer
# ---------------------------------------------------------------------------

@pytest.mark.django_db(transaction=True)
def test_successful_transfer_updates_both_balances(tenant, product, warehouses):
    wh_a, wh_b = warehouses
    seed_balance(tenant, product, wh_a, 100)
    seed_balance(tenant, product, wh_b, 10)

    ref_id = str(uuid.uuid4())
    outbound, inbound = StockService.transfer_between_warehouses(
        tenant=tenant,
        product=product,
        variant=None,
        from_warehouse_id=wh_a,
        to_warehouse_id=wh_b,
        qty=25,
        reference_id=ref_id,
    )

    balance_a = get_balance(tenant, product, wh_a)
    balance_b = get_balance(tenant, product, wh_b)

    assert balance_a.qty_on_hand == 75, f'Expected 75, got {balance_a.qty_on_hand}'
    assert balance_b.qty_on_hand == 35, f'Expected 35, got {balance_b.qty_on_hand}'


# ---------------------------------------------------------------------------
# Test 2: Two ledger entries created with correct movement types
# ---------------------------------------------------------------------------

@pytest.mark.django_db(transaction=True)
def test_transfer_creates_correct_ledger_entries(tenant, product, warehouses):
    wh_a, wh_b = warehouses
    seed_balance(tenant, product, wh_a, 50)
    seed_balance(tenant, product, wh_b, 0)

    ref_id = str(uuid.uuid4())
    outbound, inbound = StockService.transfer_between_warehouses(
        tenant=tenant,
        product=product,
        variant=None,
        from_warehouse_id=wh_a,
        to_warehouse_id=wh_b,
        qty=20,
        reference_id=ref_id,
    )

    assert outbound.movement_type == 'OUTBOUND_TRANSFER'
    assert inbound.movement_type == 'INBOUND_TRANSFER'
    assert outbound.qty_delta == -20
    assert inbound.qty_delta == 20
    assert outbound.reference_id == ref_id
    assert inbound.reference_id == ref_id
    assert outbound.warehouse_id == wh_a
    assert inbound.warehouse_id == wh_b


# ---------------------------------------------------------------------------
# Test 3: Simulated failure on second leg → full rollback
# ---------------------------------------------------------------------------

@pytest.mark.django_db(transaction=True)
def test_failure_on_second_leg_rolls_back_both_warehouses(tenant, product, warehouses):
    wh_a, wh_b = warehouses
    seed_balance(tenant, product, wh_a, 100)
    seed_balance(tenant, product, wh_b, 50)

    # Patch the inbound ledger creation to raise an error AFTER the
    # outbound balance has been decremented, simulating a partial failure.
    original_create = None
    call_count = [0]

    from apps.nexus_inventory.models import StockLedger

    original_create = StockLedger.objects.create

    def failing_create(**kwargs):
        call_count[0] += 1
        if call_count[0] == 2:
            # Second call = inbound ledger entry — explode here
            raise RuntimeError('Simulated DB error on inbound ledger write')
        return original_create(**kwargs)

    with patch.object(StockLedger.objects, 'create', side_effect=failing_create):
        with pytest.raises(RuntimeError, match='Simulated DB error'):
            StockService.transfer_between_warehouses(
                tenant=tenant,
                product=product,
                variant=None,
                from_warehouse_id=wh_a,
                to_warehouse_id=wh_b,
                qty=30,
                reference_id=str(uuid.uuid4()),
            )

    # Verify NEITHER balance changed — the transaction was rolled back
    balance_a = get_balance(tenant, product, wh_a)
    balance_b = get_balance(tenant, product, wh_b)

    assert balance_a.qty_on_hand == 100, (
        f'Source warehouse changed after failed transfer! on_hand={balance_a.qty_on_hand}'
    )
    assert balance_b.qty_on_hand == 50, (
        f'Destination warehouse changed after failed transfer! on_hand={balance_b.qty_on_hand}'
    )


# ---------------------------------------------------------------------------
# Test 4: Insufficient source stock → raises InsufficientStockError, no changes
# ---------------------------------------------------------------------------

@pytest.mark.django_db(transaction=True)
def test_insufficient_stock_raises_error_and_no_changes(tenant, product, warehouses):
    wh_a, wh_b = warehouses
    seed_balance(tenant, product, wh_a, 10)   # only 10 available
    seed_balance(tenant, product, wh_b, 5)

    with pytest.raises(InsufficientStockError):
        StockService.transfer_between_warehouses(
            tenant=tenant,
            product=product,
            variant=None,
            from_warehouse_id=wh_a,
            to_warehouse_id=wh_b,
            qty=50,   # requesting 50 but only 10 exist
            reference_id=str(uuid.uuid4()),
        )

    balance_a = get_balance(tenant, product, wh_a)
    balance_b = get_balance(tenant, product, wh_b)

    assert balance_a.qty_on_hand == 10
    assert balance_b.qty_on_hand == 5


# ---------------------------------------------------------------------------
# Test 5: Same source and destination → raises StockError
# ---------------------------------------------------------------------------

@pytest.mark.django_db(transaction=True)
def test_same_warehouse_raises_stock_error(tenant, product):
    seed_balance(tenant, product, 'WH-X', 100)

    with pytest.raises(StockError, match='differ'):
        StockService.transfer_between_warehouses(
            tenant=tenant,
            product=product,
            variant=None,
            from_warehouse_id='WH-X',
            to_warehouse_id='WH-X',
            qty=10,
            reference_id=str(uuid.uuid4()),
        )


# ---------------------------------------------------------------------------
# Test 6: Zero or negative qty → raises StockError
# ---------------------------------------------------------------------------

@pytest.mark.django_db(transaction=True)
def test_zero_qty_raises_stock_error(tenant, product, warehouses):
    wh_a, wh_b = warehouses
    seed_balance(tenant, product, wh_a, 100)

    with pytest.raises(StockError, match='positive'):
        StockService.transfer_between_warehouses(
            tenant=tenant,
            product=product,
            variant=None,
            from_warehouse_id=wh_a,
            to_warehouse_id=wh_b,
            qty=0,
            reference_id=str(uuid.uuid4()),
        )


@pytest.mark.django_db(transaction=True)
def test_negative_qty_raises_stock_error(tenant, product, warehouses):
    wh_a, wh_b = warehouses
    seed_balance(tenant, product, wh_a, 100)

    with pytest.raises(StockError, match='positive'):
        StockService.transfer_between_warehouses(
            tenant=tenant,
            product=product,
            variant=None,
            from_warehouse_id=wh_a,
            to_warehouse_id=wh_b,
            qty=-5,
            reference_id=str(uuid.uuid4()),
        )


# ---------------------------------------------------------------------------
# Test 7: Concurrent transfers — SELECT FOR UPDATE prevents double-spend
#
# We simulate two threads both attempting to transfer 60 units from a 100-unit
# warehouse. Only one should succeed; the other should see InsufficientStockError
# (since after the first transfer, only 40 remain and SELECT FOR UPDATE
# serialises access).
# ---------------------------------------------------------------------------

@pytest.mark.django_db(transaction=True)
def test_concurrent_transfers_no_double_spend(tenant, product, warehouses):
    wh_a, wh_b = warehouses
    seed_balance(tenant, product, wh_a, 100)
    seed_balance(tenant, product, wh_b, 0)

    results = []
    errors = []
    barrier = threading.Barrier(2, timeout=10)

    def do_transfer():
        try:
            barrier.wait()  # Both threads start at the same instant
            StockService.transfer_between_warehouses(
                tenant=tenant,
                product=product,
                variant=None,
                from_warehouse_id=wh_a,
                to_warehouse_id=wh_b,
                qty=60,
                reference_id=str(uuid.uuid4()),
            )
            results.append('success')
        except (InsufficientStockError, Exception) as e:
            errors.append(str(e))

    t1 = threading.Thread(target=do_transfer)
    t2 = threading.Thread(target=do_transfer)
    t1.start()
    t2.start()
    t1.join(timeout=15)
    t2.join(timeout=15)

    # Exactly one should have succeeded
    assert len(results) == 1, f'Expected 1 success, got {len(results)}'
    # Source warehouse should have exactly 40 left (100 - 60)
    balance_a = get_balance(tenant, product, wh_a)
    balance_b = get_balance(tenant, product, wh_b)
    assert balance_a.qty_on_hand == 40
    assert balance_b.qty_on_hand == 60


# ---------------------------------------------------------------------------
# Test 8: Balance_after field in ledger matches actual balance after transfer
# ---------------------------------------------------------------------------

@pytest.mark.django_db(transaction=True)
def test_ledger_balance_after_matches_actual_balance(tenant, product, warehouses):
    wh_a, wh_b = warehouses
    seed_balance(tenant, product, wh_a, 80)
    seed_balance(tenant, product, wh_b, 20)

    outbound, inbound = StockService.transfer_between_warehouses(
        tenant=tenant,
        product=product,
        variant=None,
        from_warehouse_id=wh_a,
        to_warehouse_id=wh_b,
        qty=15,
        reference_id=str(uuid.uuid4()),
    )

    balance_a = get_balance(tenant, product, wh_a)
    balance_b = get_balance(tenant, product, wh_b)

    assert outbound.balance_after == balance_a.qty_on_hand == 65
    assert inbound.balance_after == balance_b.qty_on_hand == 35
