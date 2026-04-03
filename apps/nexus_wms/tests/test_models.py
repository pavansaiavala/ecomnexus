import pytest

from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_wms.models import BinLocation, CycleCount, PickTask, WarehouseZone

pytestmark = pytest.mark.django_db


class TestWarehouseZone:
    def test_create_zone(self, public_tenant):
        tenant = TenantFactory()
        zone = WarehouseZone.objects.create(
            tenant=tenant, warehouse='WH-01', name='Storage A',
            zone_type='STORAGE', temperature_controlled=True,
        )
        assert zone.zone_type == 'STORAGE'
        assert zone.temperature_controlled is True

    def test_unique_zone_per_warehouse(self, public_tenant):
        tenant = TenantFactory()
        WarehouseZone.objects.create(tenant=tenant, warehouse='WH-01', name='Zone1', zone_type='STORAGE')
        with pytest.raises(Exception):
            WarehouseZone.objects.create(tenant=tenant, warehouse='WH-01', name='Zone1', zone_type='PACK')


class TestBinLocation:
    def test_create_bin(self, public_tenant):
        tenant = TenantFactory()
        zone = WarehouseZone.objects.create(tenant=tenant, warehouse='WH-01', name='S1', zone_type='STORAGE')
        bin_loc = BinLocation.objects.create(
            tenant=tenant, zone=zone, code='A-01-01',
            row='A', shelf='01', position='01',
        )
        assert str(bin_loc) == 'A-01-01 (A-01-01)'


class TestPickTask:
    def test_create_pick_task(self, public_tenant):
        import uuid
        tenant = TenantFactory()
        task = PickTask.objects.create(
            tenant=tenant, order_id=uuid.uuid4(),
            bin_locations_json=[{'bin': 'A-01-01', 'sku': 'SKU-001', 'qty': 2}],
        )
        assert task.status == 'ASSIGNED'


class TestCycleCount:
    def test_create_cycle_count(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant)
        cc = CycleCount.objects.create(
            tenant=tenant, warehouse='WH-01', initiated_by=user,
        )
        assert cc.status == 'PLANNED'
