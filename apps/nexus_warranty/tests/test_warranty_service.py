import pytest
from unittest.mock import MagicMock
from apps.nexus_warranty.services.warranty_service import WarrantyService
from apps.nexus_warranty.models import ExpiryBatch, WarrantyRecord
from apps.nexus_customers.models import Customer
from apps.nexus_products.models import Product


@pytest.fixture
def customer(public_tenant):
    return Customer.objects.create(
        tenant=public_tenant, phone='9000000020', name='Warranty Test Customer'
    )


@pytest.fixture
def product_with_warranty(public_tenant):
    return Product.objects.create(
        tenant=public_tenant, sku='WTEST001', name='Warranty Product',
        warranty_months=12,
    )


class TestWarrantyServiceCreateForOrder:

    def test_creates_record_for_line_with_warranty(self, public_tenant, customer, product_with_warranty):
        from unittest.mock import MagicMock, PropertyMock
        from django.utils import timezone
        order = MagicMock()
        order.id = __import__('uuid').uuid4()
        order.tenant = public_tenant
        order.customer = customer
        order.delivered_at = timezone.now()

        line = MagicMock()
        line.id = __import__('uuid').uuid4()
        line.product = product_with_warranty
        line.is_deleted = False
        line.serial_number = 'SN12345'

        order.line_items.filter.return_value = [line]

        created_ids = WarrantyService.create_for_order(public_tenant, order)
        assert len(created_ids) == 1

        record = WarrantyRecord.objects.get(id=created_ids[0])
        assert record.warranty_months == 12
        assert record.customer == customer

    def test_skips_products_without_warranty_months(self, public_tenant, customer):
        product = Product.objects.create(
            tenant=public_tenant, sku='NOWARRANTY', name='No Warranty',
            warranty_months=0,
        )
        order = MagicMock()
        order.id = __import__('uuid').uuid4()
        order.tenant = public_tenant
        order.customer = customer
        order.delivered_at = None

        line = MagicMock()
        line.id = __import__('uuid').uuid4()
        line.product = product
        line.is_deleted = False
        order.line_items.filter.return_value = [line]

        created_ids = WarrantyService.create_for_order(public_tenant, order)
        assert len(created_ids) == 0

    def test_is_idempotent(self, public_tenant, customer, product_with_warranty):
        order = MagicMock()
        order.id = __import__('uuid').uuid4()
        order.tenant = public_tenant
        order.customer = customer
        order.delivered_at = None

        line_id = __import__('uuid').uuid4()
        line = MagicMock()
        line.id = line_id
        line.product = product_with_warranty
        line.is_deleted = False
        line.serial_number = ''
        order.line_items.filter.return_value = [line]

        created_first  = WarrantyService.create_for_order(public_tenant, order)
        created_second = WarrantyService.create_for_order(public_tenant, order)

        assert len(created_first)  == 1
        assert len(created_second) == 0
