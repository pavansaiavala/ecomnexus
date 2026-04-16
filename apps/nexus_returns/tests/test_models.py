import pytest

from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_customers.tests.factories import CustomerFactory
from apps.nexus_returns.models import Return, ReturnShipment

pytestmark = pytest.mark.django_db


class TestReturn:

    def _make_order(self, tenant):
        from apps.nexus_orders.tests.factories import OrderFactory
        return OrderFactory(tenant=tenant)

    def test_create_return(self, public_tenant):
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        order = self._make_order(tenant)
        ret = Return.objects.create(
            tenant=tenant, order=order, customer=customer,
            reason='DAMAGED', status='REQUESTED',
        )
        assert ret.status == 'REQUESTED'
        assert ret.ai_confidence == 0

    def test_all_statuses(self, public_tenant):
        expected = {
            'REQUESTED', 'APPROVED', 'REJECTED', 'PICKUP_SCHEDULED',
            'IN_TRANSIT', 'RECEIVED', 'QC_PASS', 'QC_FAIL', 'REFUNDED',
            'LABEL_GENERATED', 'PICKED_UP', 'QC_IN_PROGRESS', 'QC_PASSED',
            'QC_FAILED', 'REFUND_INITIATED', 'REPLACEMENT_DISPATCHED', 'CLOSED',
        }
        actual = {c[0] for c in Return.STATUS_CHOICES}
        # Actual includes legacy aliases (PICKUP_SCHEDULED, QC_PASS, QC_FAIL)
        assert expected <= actual, f'Missing: {expected - actual}'
        # Check new statuses are present
        new_statuses = {'LABEL_GENERATED', 'PICKED_UP', 'QC_IN_PROGRESS', 
                        'QC_PASSED', 'QC_FAILED', 'REFUND_INITIATED', 
                        'REPLACEMENT_DISPATCHED', 'CLOSED'}
        assert new_statuses <= actual, f'New statuses missing: {new_statuses - actual}'

    def test_all_reasons(self, public_tenant):
        expected = {
            'WRONG_PRODUCT', 'DAMAGED', 'SIZE_FIT', 'QUALITY',
            'NOT_AS_DESCRIBED', 'CHANGED_MIND', 'LATE_DELIVERY', 'OTHER',
        }
        actual = {c[0] for c in Return.REASON_CHOICES}
        assert actual == expected


class TestReturnShipment:

    def test_create_shipment(self, public_tenant):
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        from apps.nexus_orders.tests.factories import OrderFactory
        order = OrderFactory(tenant=tenant)
        ret = Return.objects.create(
            tenant=tenant, order=order, customer=customer,
            reason='SIZE_FIT', status='APPROVED',
        )
        shipment = ReturnShipment.objects.create(
            tenant=tenant, return_request=ret,
            awb='RET-AWB-001',
        )
        assert shipment.awb == 'RET-AWB-001'
        assert ret.shipment == shipment
