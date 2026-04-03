import pytest

from apps.nexus_core.managers import set_current_tenant
from apps.nexus_core.tests.factories import TenantFactory

from .factories import CustomerAddressFactory, CustomerFactory, CustomerSegmentFactory

pytestmark = pytest.mark.django_db


class TestCustomer:

    def test_create_customer(self, public_tenant):
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant, name='Rajesh Kumar')
        assert customer.phone.startswith('+91')
        assert customer.rfm_segment == 'NEW'
        assert customer.lifetime_value == 0

    def test_unique_phone_per_tenant(self, public_tenant):
        tenant = TenantFactory()
        CustomerFactory(tenant=tenant, phone='+919900000001')
        with pytest.raises(Exception):
            CustomerFactory(tenant=tenant, phone='+919900000001')

    def test_same_phone_different_tenants(self, public_tenant):
        t1 = TenantFactory()
        t2 = TenantFactory()
        c1 = CustomerFactory(tenant=t1, phone='+919900099999')
        c2 = CustomerFactory(tenant=t2, phone='+919900099999')
        assert c1.pk != c2.pk


class TestCustomerAddress:

    def test_create_address(self, public_tenant):
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        address = CustomerAddressFactory(tenant=tenant, customer=customer)
        assert address.is_default is True
        assert address.label == 'HOME'
        assert customer.addresses.count() == 1


class TestCustomerSegment:

    def test_create_segment(self, public_tenant):
        tenant = TenantFactory()
        segment = CustomerSegmentFactory(tenant=tenant, name='Champions')
        assert segment.member_count == 0
        assert segment.rules_json == {'rfm_segment': 'CHAMPION'}


class TestCustomerTenantIsolation:

    def test_tenant_scoping(self, public_tenant):
        from apps.nexus_customers.models import Customer

        t1 = TenantFactory()
        t2 = TenantFactory()
        CustomerFactory(tenant=t1, name='Customer A')
        CustomerFactory(tenant=t2, name='Customer B')

        set_current_tenant(t1)
        customers = Customer.objects.all()
        names = [c.name for c in customers]
        assert 'Customer A' in names
        assert 'Customer B' not in names
