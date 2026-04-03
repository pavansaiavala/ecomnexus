from datetime import date

import pytest

from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_customers.tests.factories import CustomerFactory
from apps.nexus_products.tests.factories import ProductFactory
from apps.nexus_warranty.models import ExpiryBatch, WarrantyClaim, WarrantyRecord

pytestmark = pytest.mark.django_db


class TestWarrantyRecord:
    def test_create_warranty(self, public_tenant):
        import uuid
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        product = ProductFactory(tenant=tenant)
        wr = WarrantyRecord.objects.create(
            tenant=tenant, order_line_item_id=uuid.uuid4(),
            customer=customer, product=product,
            serial_number='SN-12345', warranty_months=12,
            start_date=date(2026, 1, 1), expiry_date=date(2027, 1, 1),
        )
        assert wr.is_active is True
        assert wr.claim_count == 0


class TestWarrantyClaim:
    def test_create_claim(self, public_tenant):
        import uuid
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        product = ProductFactory(tenant=tenant)
        wr = WarrantyRecord.objects.create(
            tenant=tenant, order_line_item_id=uuid.uuid4(),
            customer=customer, product=product,
            warranty_months=12, start_date=date(2026, 1, 1),
            expiry_date=date(2027, 1, 1),
        )
        claim = WarrantyClaim.objects.create(
            tenant=tenant, warranty=wr, customer=customer,
            issue_description='Screen flickering',
        )
        assert claim.status == 'OPEN'
        assert wr.claims.count() == 1


class TestExpiryBatch:
    def test_create_fefo_batch(self, public_tenant):
        tenant = TenantFactory()
        product = ProductFactory(tenant=tenant)
        batch = ExpiryBatch.objects.create(
            tenant=tenant, product=product,
            batch_number='BATCH-2026-001',
            expiry_date=date(2026, 12, 31),
            quantity_remaining=500, location='WH-01/Z1',
        )
        assert batch.quantity_remaining == 500
