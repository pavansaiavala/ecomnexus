import json

import pytest
from django.db import IntegrityError

from apps.nexus_core.managers import set_current_tenant
from apps.nexus_core.models import (
    ApiKey,
    AuditLog,
    FeatureFlag,
    TenantSettings,
)

from .factories import TenantFactory, TenantSettingsFactory, UserFactory

pytestmark = pytest.mark.django_db


class TestNexusBaseModelSoftDelete:

    def test_soft_delete_sets_is_deleted_and_deleted_at(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        setting = TenantSettingsFactory(tenant=tenant)
        assert setting.is_deleted is False
        assert setting.deleted_at is None

        setting.soft_delete()

        setting.refresh_from_db()
        assert setting.is_deleted is True
        assert setting.deleted_at is not None

    def test_soft_delete_creates_audit_log(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant)
        set_current_tenant(tenant)
        setting = TenantSettingsFactory(tenant=tenant)
        setting.soft_delete(user=user)

        logs = AuditLog.objects.filter(
            tenant=tenant,
            action='SOFT_DELETE',
            model_name='TenantSettings',
            object_id=str(setting.pk),
        )
        assert logs.count() == 1
        assert logs.first().user == user


class TestNexusTenantManager:

    def test_excludes_soft_deleted_records(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        s1 = TenantSettingsFactory(tenant=tenant, key='active_key')
        s2 = TenantSettingsFactory(tenant=tenant, key='deleted_key')
        s2.soft_delete()

        active = TenantSettings.objects.all()
        assert s1 in active
        assert s2 not in active

    def test_deleted_returns_only_soft_deleted(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        s1 = TenantSettingsFactory(tenant=tenant, key='active_key_2')
        s2 = TenantSettingsFactory(tenant=tenant, key='deleted_key_2')
        s2.soft_delete()

        deleted = TenantSettings.objects.deleted()
        assert s2 in deleted
        assert s1 not in deleted


class TestTenantSettings:

    def test_get_returns_string(self, public_tenant):
        tenant = TenantFactory()
        TenantSettingsFactory(tenant=tenant, key='str_key', value='hello', data_type='STRING')
        result = TenantSettings.get(tenant, 'str_key')
        assert result == 'hello'
        assert isinstance(result, str)

    def test_get_returns_integer(self, public_tenant):
        tenant = TenantFactory()
        TenantSettingsFactory(tenant=tenant, key='int_key', value='42', data_type='INTEGER')
        result = TenantSettings.get(tenant, 'int_key')
        assert result == 42
        assert isinstance(result, int)

    def test_get_returns_boolean(self, public_tenant):
        tenant = TenantFactory()
        TenantSettingsFactory(tenant=tenant, key='bool_key', value='true', data_type='BOOLEAN')
        result = TenantSettings.get(tenant, 'bool_key')
        assert result is True

    def test_get_returns_json(self, public_tenant):
        tenant = TenantFactory()
        data = {'foo': 'bar', 'count': 5}
        TenantSettingsFactory(
            tenant=tenant, key='json_key', value=json.dumps(data), data_type='JSON'
        )
        result = TenantSettings.get(tenant, 'json_key')
        assert result == data

    def test_get_returns_decimal(self, public_tenant):
        from decimal import Decimal

        tenant = TenantFactory()
        TenantSettingsFactory(tenant=tenant, key='dec_key', value='19.99', data_type='DECIMAL')
        result = TenantSettings.get(tenant, 'dec_key')
        assert result == Decimal('19.99')

    def test_get_returns_default_when_missing(self, public_tenant):
        tenant = TenantFactory()
        result = TenantSettings.get(tenant, 'nonexistent', default='fallback')
        assert result == 'fallback'

    def test_set_creates_new(self, public_tenant):
        tenant = TenantFactory()
        TenantSettings.set(tenant, 'new_key', 'new_value', data_type='STRING')
        assert TenantSettings.get(tenant, 'new_key') == 'new_value'

    def test_set_updates_existing(self, public_tenant):
        tenant = TenantFactory()
        TenantSettings.set(tenant, 'upd_key', 'old_value', data_type='STRING')
        TenantSettings.set(tenant, 'upd_key', 'new_value', data_type='STRING')
        assert TenantSettings.get(tenant, 'upd_key') == 'new_value'


class TestApiKey:

    def test_generate_returns_raw_key_and_stores_hash(self, public_tenant):
        import hashlib

        tenant = TenantFactory()
        api_key, raw_key = ApiKey.generate(tenant=tenant, name='Test Key')

        assert raw_key.startswith('nxk_')
        assert api_key.key_prefix == raw_key[:8]
        assert api_key.key_hash != raw_key
        assert len(api_key.key_hash) == 64

        expected_hash = hashlib.sha256(raw_key.encode()).hexdigest()
        assert api_key.key_hash == expected_hash


class TestAuditLog:

    def test_save_raises_on_update(self, public_tenant):
        tenant = TenantFactory()
        log = AuditLog.objects.create(
            tenant=tenant,
            action='CREATE',
            model_name='Test',
        )
        log.action = 'UPDATE'
        with pytest.raises(IntegrityError, match="immutable"):
            log.save()

    def test_delete_raises(self, public_tenant):
        tenant = TenantFactory()
        log = AuditLog.objects.create(
            tenant=tenant,
            action='CREATE',
            model_name='Test',
        )
        with pytest.raises(IntegrityError, match="immutable"):
            log.delete()


class TestFeatureFlag:

    def test_is_active_returns_true_when_enabled(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        FeatureFlag.objects.create(
            tenant=tenant, flag_name='test_flag', is_enabled=True
        )
        assert FeatureFlag.is_active(tenant, 'test_flag') is True

    def test_is_active_returns_false_when_disabled(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        FeatureFlag.objects.create(
            tenant=tenant, flag_name='disabled_flag', is_enabled=False
        )
        assert FeatureFlag.is_active(tenant, 'disabled_flag') is False

    def test_is_active_returns_false_when_missing(self, public_tenant):
        tenant = TenantFactory()
        assert FeatureFlag.is_active(tenant, 'nonexistent_flag') is False
