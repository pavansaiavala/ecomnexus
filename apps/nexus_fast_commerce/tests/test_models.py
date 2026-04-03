from datetime import date, time

import pytest

from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_fast_commerce.models import DarkStore, DeliverySlot, HyperlocalZone

pytestmark = pytest.mark.django_db


class TestHyperlocalZone:
    def test_create_zone(self, public_tenant):
        tenant = TenantFactory()
        zone = HyperlocalZone.objects.create(
            tenant=tenant, name='Koramangala Zone',
            dark_store='DS-BLR-01', pincodes=['560034', '560095'],
            max_delivery_minutes=15,
        )
        assert zone.max_delivery_minutes == 15
        assert len(zone.pincodes) == 2


class TestDeliverySlot:
    def test_create_slot(self, public_tenant):
        tenant = TenantFactory()
        zone = HyperlocalZone.objects.create(
            tenant=tenant, name='Test Zone', dark_store='DS-01',
        )
        slot = DeliverySlot.objects.create(
            tenant=tenant, zone=zone, date=date(2026, 4, 5),
            start_time=time(10, 0), end_time=time(11, 0),
            max_orders=50, booked_count=20,
        )
        assert slot.available_slots == 30
        assert slot.is_full is False

    def test_full_slot(self, public_tenant):
        tenant = TenantFactory()
        zone = HyperlocalZone.objects.create(
            tenant=tenant, name='Full Zone', dark_store='DS-02',
        )
        slot = DeliverySlot.objects.create(
            tenant=tenant, zone=zone, date=date(2026, 4, 5),
            start_time=time(12, 0), end_time=time(13, 0),
            max_orders=10, booked_count=10,
        )
        assert slot.is_full is True


class TestDarkStore:
    def test_create_dark_store(self, public_tenant):
        tenant = TenantFactory()
        store = DarkStore.objects.create(
            tenant=tenant, name='Indiranagar Hub', code='DS-BLR-IND',
            address='100ft Road', city='Bangalore', pincode='560038',
        )
        assert store.is_active is True
        assert store.current_order_count == 0
