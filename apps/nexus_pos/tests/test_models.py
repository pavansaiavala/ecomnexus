import uuid

import pytest

from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_pos.models import ClickCollectOrder, POSSale, POSSession

pytestmark = pytest.mark.django_db


class TestPOSSession:
    def test_create_session(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant)
        session = POSSession.objects.create(
            tenant=tenant, operator=user, store='Store Mumbai',
            cash_opening_paise=50000,
        )
        assert session.closed_at is None
        assert 'OPEN' in str(session)


class TestPOSSale:
    def test_create_sale(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant)
        sale = POSSale.objects.create(
            tenant=tenant, store='Store Mumbai', operator=user,
            items_json=[{'sku': 'SKU-001', 'qty': 1, 'price': 99900}],
            subtotal_paise=99900, tax_paise=17982,
            total_paise=117882, payment_method='UPI',
        )
        assert sale.total_paise == 117882


class TestClickCollect:
    def test_create_click_collect(self, public_tenant):
        tenant = TenantFactory()
        cc = ClickCollectOrder.objects.create(
            tenant=tenant, order_id=uuid.uuid4(),
            store='Store Delhi', collection_otp='123456',
        )
        assert cc.collected_at is None
        assert 'Waiting' in str(cc)
