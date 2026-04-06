import pytest

from apps.nexus_inventory.models import InventoryTransaction, StockBucket
from apps.nexus_orders.services.inventory_service import (
    InsufficientStockError,
    InventoryService,
)
from apps.nexus_orders.tests.factories import OrderFactory, OrderLineItemFactory


@pytest.mark.django_db
class TestInventoryService:
    def test_soft_reserve_moves_available_to_soft_reserved(self, public_tenant, product_factory):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        product = product_factory(tenant=tenant)
        # Create available stock
        available = StockBucket.objects.create(
            tenant=tenant,
            product=product,
            bucket_type='AVAILABLE',
            quantity=100,
        )

        order = OrderFactory(tenant=tenant)
        OrderLineItemFactory(order=order, product=product, variant=None, quantity=5)

        InventoryService.soft_reserve(order)

        available.refresh_from_db()
        assert available.quantity == 95  # 100 - 5

        soft_reserved = StockBucket.objects.get(
            tenant=tenant, product=product, bucket_type='SOFT_RESERVED'
        )
        assert soft_reserved.quantity == 5

    def test_soft_reserve_creates_inventory_transaction(self, public_tenant, product_factory):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        product = product_factory(tenant=tenant)
        StockBucket.objects.create(
            tenant=tenant,
            product=product,
            bucket_type='AVAILABLE',
            quantity=100,
        )

        order = OrderFactory(tenant=tenant)
        OrderLineItemFactory(order=order, product=product, variant=None, quantity=5)

        InventoryService.soft_reserve(order)

        transaction_record = InventoryTransaction.objects.filter(
            tenant=tenant,
            product=product,
            reference_type='ORDER',
            reference_id=str(order.id),
        ).first()
        assert transaction_record is not None
        assert transaction_record.reason == 'ORDER_SOFT_RESERVE'

    def test_soft_reserve_raises_insufficient_stock(self, public_tenant, product_factory):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        product = product_factory(tenant=tenant)
        StockBucket.objects.create(
            tenant=tenant,
            product=product,
            bucket_type='AVAILABLE',
            quantity=2,
        )

        order = OrderFactory(tenant=tenant)
        OrderLineItemFactory(order=order, product=product, variant=None, quantity=5)

        with pytest.raises(InsufficientStockError):
            InventoryService.soft_reserve(order)

    def test_soft_reserve_is_atomic(self, public_tenant, product_factory):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        """Partial failure should roll back entire transaction."""
        product1 = product_factory(tenant=tenant)
        product2 = product_factory(tenant=tenant)

        StockBucket.objects.create(
            tenant=tenant, product=product1, bucket_type='AVAILABLE', quantity=10
        )
        # product2 has no stock - should fail

        order = OrderFactory(tenant=tenant)
        OrderLineItemFactory(order=order, product=product1, variant=None, quantity=5)
        OrderLineItemFactory(order=order, product=product2, variant=None, quantity=5)

        with pytest.raises(InsufficientStockError):
            InventoryService.soft_reserve(order)

        # product1 should still have 10 (transaction rolled back)
        available1 = StockBucket.objects.get(
            tenant=tenant, product=product1, bucket_type='AVAILABLE'
        )
        assert available1.quantity == 10

    def test_confirm_reservation_moves_soft_to_hard_reserved(self, public_tenant, product_factory):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        product = product_factory(tenant=tenant)
        StockBucket.objects.create(
            tenant=tenant, product=product, bucket_type='SOFT_RESERVED', quantity=5
        )

        order = OrderFactory(tenant=tenant)
        OrderLineItemFactory(order=order, product=product, variant=None, quantity=5)

        InventoryService.confirm_reservation(order)

        soft = StockBucket.objects.get(
            tenant=tenant, product=product, bucket_type='SOFT_RESERVED'
        )
        assert soft.quantity == 0

        hard = StockBucket.objects.get(
            tenant=tenant, product=product, bucket_type='HARD_RESERVED'
        )
        assert hard.quantity == 5

    def test_release_reservation_returns_to_available(self, public_tenant, product_factory):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        product = product_factory(tenant=tenant)
        StockBucket.objects.create(
            tenant=tenant, product=product, bucket_type='HARD_RESERVED', quantity=5
        )

        order = OrderFactory(tenant=tenant)
        OrderLineItemFactory(order=order, product=product, variant=None, quantity=5)

        InventoryService.release_reservation(order)

        hard = StockBucket.objects.get(
            tenant=tenant, product=product, bucket_type='HARD_RESERVED'
        )
        assert hard.quantity == 0

        available = StockBucket.objects.get(
            tenant=tenant, product=product, bucket_type='AVAILABLE'
        )
        assert available.quantity == 5

    def test_decrement_on_pack_clears_hard_reserved(self, public_tenant, product_factory):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        product = product_factory(tenant=tenant)
        hard = StockBucket.objects.create(
            tenant=tenant, product=product, bucket_type='HARD_RESERVED', quantity=5
        )

        order = OrderFactory(tenant=tenant)
        OrderLineItemFactory(order=order, product=product, variant=None, quantity=5)

        InventoryService.decrement_on_pack(order)

        hard.refresh_from_db()
        assert hard.quantity == 0
