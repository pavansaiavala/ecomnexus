import uuid

import pytest

from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_custom_products.models import DesignApproval, PrintVendor, ProductionJob

pytestmark = pytest.mark.django_db


class TestPrintVendor:
    def test_create_vendor(self, public_tenant):
        tenant = TenantFactory()
        vendor = PrintVendor.objects.create(
            tenant=tenant, name='Printful India',
            api_type='PRINTFUL', turnaround_days=5,
            supported_product_types_json=['t-shirt', 'mug', 'poster'],
        )
        assert vendor.turnaround_days == 5
        assert len(vendor.supported_product_types_json) == 3


class TestProductionJob:
    def test_create_job(self, public_tenant):
        tenant = TenantFactory()
        vendor = PrintVendor.objects.create(
            tenant=tenant, name='Test Vendor', api_type='CUSTOM',
        )
        job = ProductionJob.objects.create(
            tenant=tenant, order_line_item_id=uuid.uuid4(),
            vendor=vendor, customer_spec_json={'text': 'Happy Birthday'},
            production_sla_hours=48,
        )
        assert job.status == 'QUEUED'
        assert job.production_sla_hours == 48


class TestDesignApproval:
    def test_create_approval(self, public_tenant):
        tenant = TenantFactory()
        job = ProductionJob.objects.create(
            tenant=tenant, order_line_item_id=uuid.uuid4(),
        )
        approval = DesignApproval.objects.create(
            tenant=tenant, production_job=job,
            preview_url='https://cdn.example.com/preview.jpg',
        )
        assert approval.customer_approved_at is None
        assert 'Pending' in str(approval)
