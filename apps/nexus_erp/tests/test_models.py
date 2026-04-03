import pytest

from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_erp.models import ERPMapping, ERPSyncLog

pytestmark = pytest.mark.django_db


class TestERPSyncLog:

    def test_create_sync_log(self, public_tenant):
        tenant = TenantFactory()
        log = ERPSyncLog.objects.create(
            tenant=tenant,
            direction='TO_ERP',
            entity_type='SALES_INVOICE',
            nexus_id='abc-123',
            erp_doctype='Sales Invoice',
            status='SUCCESS',
        )
        assert log.direction == 'TO_ERP'
        assert log.status == 'SUCCESS'

    def test_all_entity_types(self, public_tenant):
        expected = {'SALES_INVOICE', 'CREDIT_NOTE', 'PAYMENT_ENTRY', 'PURCHASE_ORDER', 'JOURNAL_ENTRY'}
        actual = {c[0] for c in ERPSyncLog.ENTITY_TYPE_CHOICES}
        assert actual == expected

    def test_all_directions(self, public_tenant):
        expected = {'TO_ERP', 'FROM_ERP'}
        actual = {c[0] for c in ERPSyncLog.DIRECTION_CHOICES}
        assert actual == expected


class TestERPMapping:

    def test_create_mapping(self, public_tenant):
        tenant = TenantFactory()
        mapping = ERPMapping.objects.create(
            tenant=tenant,
            nexus_model='Invoice',
            nexus_id='abc-123',
            erp_doctype='Sales Invoice',
            erp_name='SINV-00001',
        )
        assert mapping.erp_name == 'SINV-00001'

    def test_unique_mapping_per_tenant(self, public_tenant):
        tenant = TenantFactory()
        ERPMapping.objects.create(
            tenant=tenant, nexus_model='Invoice',
            nexus_id='abc-123', erp_doctype='Sales Invoice',
            erp_name='SINV-00001',
        )
        with pytest.raises(Exception):
            ERPMapping.objects.create(
                tenant=tenant, nexus_model='Invoice',
                nexus_id='abc-123', erp_doctype='Sales Invoice',
                erp_name='SINV-00002',
            )
