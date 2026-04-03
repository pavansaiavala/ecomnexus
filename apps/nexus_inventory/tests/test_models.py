import pytest

from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_inventory.models import InventoryTransaction, StockBucket
from apps.nexus_products.tests.factories import ProductFactory

pytestmark = pytest.mark.django_db


class TestStockBucket:

    def test_create_bucket(self, public_tenant):
        tenant = TenantFactory()
        product = ProductFactory(tenant=tenant)
        bucket = StockBucket.objects.create(
            tenant=tenant, product=product, warehouse='WH-01',
            bucket_type='AVAILABLE', quantity=100,
        )
        assert bucket.quantity == 100
        assert bucket.bucket_type == 'AVAILABLE'

    def test_multiple_bucket_types(self, public_tenant):
        tenant = TenantFactory()
        product = ProductFactory(tenant=tenant)
        StockBucket.objects.create(
            tenant=tenant, product=product, warehouse='WH-01',
            bucket_type='AVAILABLE', quantity=100,
        )
        StockBucket.objects.create(
            tenant=tenant, product=product, warehouse='WH-01',
            bucket_type='DAMAGED', quantity=5,
        )
        buckets = StockBucket.objects.all_tenants().filter(tenant=tenant, product=product)
        assert buckets.count() == 2

    def test_unique_constraint(self, public_tenant):
        from apps.nexus_products.tests.factories import ProductVariantFactory

        tenant = TenantFactory()
        product = ProductFactory(tenant=tenant)
        variant = ProductVariantFactory(tenant=tenant, product=product)
        StockBucket.objects.create(
            tenant=tenant, product=product, variant=variant,
            warehouse='WH-01', bucket_type='AVAILABLE', quantity=50,
        )
        with pytest.raises(Exception):
            StockBucket.objects.create(
                tenant=tenant, product=product, variant=variant,
                warehouse='WH-01', bucket_type='AVAILABLE', quantity=25,
            )


class TestInventoryTransaction:

    def test_create_transaction(self, public_tenant):
        tenant = TenantFactory()
        product = ProductFactory(tenant=tenant)
        txn = InventoryTransaction.objects.create(
            tenant=tenant, product=product, quantity=50,
            reason='Initial stock', reference_type='PURCHASE_ORDER',
            reference_id='PO-001',
        )
        assert txn.quantity == 50
        assert txn.reason == 'Initial stock'

    def test_transaction_with_buckets(self, public_tenant):
        tenant = TenantFactory()
        product = ProductFactory(tenant=tenant)
        from_b = StockBucket.objects.create(
            tenant=tenant, product=product, warehouse='WH-01',
            bucket_type='AVAILABLE', quantity=100,
        )
        to_b = StockBucket.objects.create(
            tenant=tenant, product=product, warehouse='WH-01',
            bucket_type='SOFT_RESERVED', quantity=0,
        )
        txn = InventoryTransaction.objects.create(
            tenant=tenant, product=product, quantity=10,
            from_bucket=from_b, to_bucket=to_b,
            reason='Order reserve',
        )
        assert txn.from_bucket == from_b
        assert txn.to_bucket == to_b
