"""
Phase 3 tests — Audit Logs & Traceability.
Covers: MOD-13 — AuditService, extended fields, export, retention sweep.
"""
import csv
import io
from datetime import timedelta
from unittest.mock import MagicMock, patch

import pytest
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.nexus_core.managers import set_current_tenant
from apps.nexus_core.models import AuditLog
from apps.nexus_core.services.audit_service import AuditService
from apps.nexus_core.tests.factories import TenantFactory, UserFactory

pytestmark = pytest.mark.django_db


def make_client(user):
    client = APIClient()
    token = RefreshToken.for_user(user)
    client.credentials(HTTP_AUTHORIZATION=f'Bearer {token.access_token}')
    return client


# ══════════════════════════════════════════════════════════════
# 1. AUDIT LOG MODEL EXTENSIONS
# ══════════════════════════════════════════════════════════════

class TestAuditLogModelExtensions:

    def test_audit_log_has_log_type_field(self, public_tenant):
        tenant = TenantFactory()
        log = AuditLog.objects.create(
            tenant=tenant, action='LOGIN', model_name='User',
        )
        assert hasattr(log, 'log_type')

    def test_audit_log_has_actor_fields(self, public_tenant):
        tenant = TenantFactory()
        log = AuditLog.objects.create(
            tenant=tenant, action='UPDATE', model_name='User',
        )
        assert hasattr(log, 'actor_name')
        assert hasattr(log, 'actor_role')

    def test_audit_log_has_resource_fields(self, public_tenant):
        tenant = TenantFactory()
        log = AuditLog.objects.create(
            tenant=tenant, action='CREATE', model_name='Order',
        )
        assert hasattr(log, 'resource_type')
        assert hasattr(log, 'resource_label')

    def test_audit_log_has_error_message(self, public_tenant):
        tenant = TenantFactory()
        log = AuditLog.objects.create(
            tenant=tenant, action='LOGIN_FAILED', model_name='User',
        )
        assert hasattr(log, 'error_message')

    def test_audit_log_immutable_update_raises(self, public_tenant):
        from django.db import IntegrityError
        tenant = TenantFactory()
        log = AuditLog.objects.create(
            tenant=tenant, action='LOGIN', model_name='User',
        )
        with pytest.raises(IntegrityError):
            log.action = 'LOGOUT'
            log.save()

    def test_audit_log_delete_raises(self, public_tenant):
        from django.db import IntegrityError
        tenant = TenantFactory()
        log = AuditLog.objects.create(
            tenant=tenant, action='LOGIN', model_name='User',
        )
        with pytest.raises(IntegrityError):
            log.delete()

    def test_new_action_choices_present(self, public_tenant):
        valid_actions = [c[0] for c in AuditLog.ACTION_CHOICES]
        new_actions = [
            'LOGIN_FAILED', 'ACCOUNT_LOCKED', 'INVITE_CREATED',
            'INVITE_ACCEPTED', 'MFA_ENROLLED', 'MFA_DISABLED',
            'PASSWORD_CHANGED', 'SESSION_REVOKED', 'PERMISSION_GRANTED',
            'WORKFLOW_RULE_CREATED', 'EXPORT_CREATED', 'SECURITY_AI_QUERIED',
        ]
        for action in new_actions:
            assert action in valid_actions, f'{action} missing from ACTION_CHOICES'


# ══════════════════════════════════════════════════════════════
# 2. AUDIT SERVICE
# ══════════════════════════════════════════════════════════════

class TestAuditService:

    def test_log_creates_audit_log_row(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant)
        before = AuditLog.objects.filter(tenant=tenant).count()
        AuditService.log(
            tenant=tenant, user=user, action='LOGIN',
            model_name='User', object_id=str(user.id),
        )
        after = AuditLog.objects.filter(tenant=tenant).count()
        assert after == before + 1

    def test_log_populates_actor_name(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, first_name='Ada', last_name='Lovelace')
        AuditService.log(
            tenant=tenant, user=user, action='LOGIN', model_name='User',
        )
        log = AuditLog.objects.filter(tenant=tenant, action='LOGIN').first()
        assert 'Ada' in log.actor_name or 'Lovelace' in log.actor_name

    def test_log_populates_actor_role(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, role='OPS_MANAGER')
        AuditService.log(
            tenant=tenant, user=user, action='UPDATE', model_name='Order',
        )
        log = AuditLog.objects.filter(tenant=tenant, action='UPDATE').first()
        assert log.actor_role == 'OPS_MANAGER'

    def test_log_auto_classifies_log_type(self, public_tenant):
        tenant = TenantFactory()
        AuditService.log(
            tenant=tenant, action='LOGIN', model_name='User',
        )
        log = AuditLog.objects.filter(tenant=tenant, action='LOGIN').first()
        assert log.log_type == 'auth'

    def test_log_populates_resource_label(self, public_tenant):
        tenant = TenantFactory()
        AuditService.log(
            tenant=tenant, action='UPDATE', model_name='Order',
            resource_label='NXS-2026-000042',
        )
        log = AuditLog.objects.filter(tenant=tenant, action='UPDATE').first()
        assert log.resource_label == 'NXS-2026-000042'

    def test_log_never_raises_on_exception(self, public_tenant):
        """AuditService.log must swallow all exceptions silently."""
        with patch('apps.nexus_core.models.AuditLog.objects') as mock_objects:
            mock_objects.create.side_effect = Exception('DB error')
            # Must not raise
            AuditService.log(
                tenant=MagicMock(), action='LOGIN', model_name='User',
            )

    def test_log_ip_address_stored(self, public_tenant):
        tenant = TenantFactory()
        AuditService.log(
            tenant=tenant, action='LOGIN', model_name='User',
            ip_address='192.168.1.100',
        )
        log = AuditLog.objects.filter(tenant=tenant, action='LOGIN').first()
        assert log.ip_address == '192.168.1.100'

    def test_log_error_message_stored(self, public_tenant):
        tenant = TenantFactory()
        AuditService.log(
            tenant=tenant, action='LOGIN_FAILED', model_name='User',
            error_message='Invalid password attempt 3/5',
        )
        log = AuditLog.objects.filter(tenant=tenant, action='LOGIN_FAILED').first()
        assert log.error_message == 'Invalid password attempt 3/5'

    def test_log_async_dispatches_celery_task(self, public_tenant):
        tenant = TenantFactory()
        with patch('apps.nexus_core.tasks.write_audit_log_async') as mock_task:
            mock_task.delay = MagicMock()
            AuditService.log_async(
                tenant_id=str(tenant.id),
                action='UPDATE',
                model_name='Order',
                object_id='test-order-id',
            )
            mock_task.delay.assert_called_once()

    def test_log_async_never_raises(self, public_tenant):
        """log_async must not raise even if Celery is unavailable."""
        with patch('apps.nexus_core.tasks.write_audit_log_async') as mock_task:
            mock_task.delay.side_effect = Exception('Celery connection failed')
            # Must not raise
            AuditService.log_async(
                tenant_id='bad-id',
                action='UPDATE',
                model_name='Order',
            )

    def test_get_ip_from_x_forwarded_for(self, public_tenant):
        request = MagicMock()
        request.META = {'HTTP_X_FORWARDED_FOR': '203.0.113.1, 10.0.0.1'}
        ip = AuditService.get_ip(request)
        assert ip == '203.0.113.1'

    def test_get_ip_from_remote_addr(self, public_tenant):
        request = MagicMock()
        request.META = {'REMOTE_ADDR': '10.0.0.5'}
        ip = AuditService.get_ip(request)
        assert ip == '10.0.0.5'


# ══════════════════════════════════════════════════════════════
# 3. AUDIT LOG API ENDPOINTS
# ══════════════════════════════════════════════════════════════

class TestAuditLogListEndpoint:

    def test_list_returns_200_for_owner(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, role='OWNER')
        client = make_client(user)
        resp = client.get('/api/audit-logs/')
        assert resp.status_code == 200

    def test_list_denied_for_ops_manager(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, role='OPS_MANAGER')
        client = make_client(user)
        resp = client.get('/api/audit-logs/')
        assert resp.status_code == 403

    def test_list_filters_by_log_type(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, role='OWNER')
        AuditService.log(tenant=tenant, action='LOGIN', model_name='User', log_type='auth')
        AuditService.log(tenant=tenant, action='UPDATE', model_name='Order', log_type='data')
        client = make_client(user)
        resp = client.get('/api/audit-logs/?log_type=auth')
        assert resp.status_code == 200
        for entry in resp.data:
            assert entry['log_type'] == 'auth'

    def test_list_filters_by_date_range(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, role='OWNER')
        AuditService.log(tenant=tenant, action='LOGIN', model_name='User')
        client = make_client(user)
        now = timezone.now()
        resp = client.get(
            f'/api/audit-logs/'
            f'?date_from={(now - timedelta(hours=1)).isoformat()}'
            f'&date_to={now.isoformat()}'
        )
        assert resp.status_code == 200

    def test_list_returns_new_fields(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, role='OWNER')
        AuditService.log(
            tenant=tenant, user=user, action='LOGIN',
            model_name='User', resource_label='test@example.com',
        )
        client = make_client(user)
        resp = client.get('/api/audit-logs/')
        assert resp.status_code == 200
        if resp.data:
            entry = resp.data[0]
            for field in ['log_type', 'actor_name', 'actor_role', 'resource_label']:
                assert field in entry, f'Missing field: {field}'


class TestAuditLogExportEndpoint:

    def test_csv_export_returns_200_and_correct_content_type(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, role='OWNER')
        AuditService.log(tenant=tenant, action='LOGIN', model_name='User')
        client = make_client(user)
        resp = client.get('/api/audit-logs/export/?format=csv')
        assert resp.status_code == 200
        assert 'text/csv' in resp.get('Content-Type', '')

    def test_json_export_returns_200_and_json_content_type(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, role='OWNER')
        AuditService.log(tenant=tenant, action='LOGIN', model_name='User')
        client = make_client(user)
        resp = client.get('/api/audit-logs/export/?format=json')
        assert resp.status_code == 200
        assert 'application/json' in resp.get('Content-Type', '')

    def test_export_window_over_90_days_returns_400(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, role='OWNER')
        now = timezone.now()
        date_from = (now - timedelta(days=100)).isoformat()
        date_to = now.isoformat()
        client = make_client(user)
        resp = client.get(f'/api/audit-logs/export/?date_from={date_from}&date_to={date_to}')
        assert resp.status_code == 400

    def test_export_creates_audit_event(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, role='OWNER')
        client = make_client(user)
        before = AuditLog.objects.filter(tenant=tenant, action='EXPORT_CREATED').count()
        client.get('/api/audit-logs/export/?format=csv')
        after = AuditLog.objects.filter(tenant=tenant, action='EXPORT_CREATED').count()
        assert after == before + 1

    def test_export_denied_for_non_owner(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, role='CSR')
        client = make_client(user)
        resp = client.get('/api/audit-logs/export/')
        assert resp.status_code == 403


class TestSecurityAIPanelEndpoint:

    def test_security_ai_denied_for_starter_plan(self, public_tenant):
        tenant = TenantFactory(plan='STARTER')
        user = UserFactory(tenant=tenant, role='OWNER')
        client = make_client(user)
        resp = client.post('/api/audit-logs/security-ai/', {'period_hours': 24})
        assert resp.status_code == 403

    def test_security_ai_requires_growth_plan(self, public_tenant):
        tenant = TenantFactory(plan='GROWTH')
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, role='OWNER')
        client = make_client(user)
        with patch('apps.nexus_zeron.services.router.ZeronRouter') as mock_router:
            mock_result = MagicMock()
            mock_result.status = 'COMPLETED'
            mock_result.output_json = {'findings': [], 'summary': 'All clear'}
            mock_result.id = 'test-task-id'
            mock_router.run_task.return_value = mock_result
            resp = client.post('/api/audit-logs/security-ai/', {'period_hours': 24})
        # 200 or 503 (if Zeron not available), but NOT 403
        assert resp.status_code in (200, 503)

    def test_security_ai_max_period_168_hours(self, public_tenant):
        """Period is clamped to 168 hours (1 week) max."""
        tenant = TenantFactory(plan='GROWTH')
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, role='OWNER')
        client = make_client(user)
        with patch('apps.nexus_zeron.services.router.ZeronRouter') as mock_router:
            mock_result = MagicMock()
            mock_result.status = 'COMPLETED'
            mock_result.output_json = {}
            mock_result.id = 'test'
            mock_router.run_task.return_value = mock_result
            resp = client.post('/api/audit-logs/security-ai/', {'period_hours': 9999})
        # Should not error — period is clamped
        assert resp.status_code in (200, 503)


# ══════════════════════════════════════════════════════════════
# 4. SWEEP AUDIT LOGS TASK
# ══════════════════════════════════════════════════════════════

class TestSweepAuditLogs:

    def test_sweep_deletes_old_logs_beyond_retention(self, public_tenant):
        from apps.nexus_core.tasks import sweep_audit_logs
        from apps.nexus_core.models import TenantSettings

        tenant = TenantFactory()
        set_current_tenant(tenant)
        TenantSettings.set(tenant, 'audit_log_retention_days', '90')

        # Create an old log (110 days ago)
        old_log = AuditLog.objects.create(
            tenant=tenant, action='LOGIN', model_name='User',
        )
        AuditLog.objects.filter(id=old_log.id).update(
            created_at=timezone.now() - timedelta(days=110),
        )

        # Create a recent log (10 days ago)
        recent_log = AuditLog.objects.create(
            tenant=tenant, action='LOGOUT', model_name='User',
        )

        sweep_audit_logs()

        assert not AuditLog.objects.filter(id=old_log.id).exists()
        assert AuditLog.objects.filter(id=recent_log.id).exists()

    def test_sweep_enforces_minimum_90_day_retention(self, public_tenant):
        """Even if tenant sets 10 days, we keep minimum 90 days."""
        from apps.nexus_core.tasks import sweep_audit_logs
        from apps.nexus_core.models import TenantSettings

        tenant = TenantFactory()
        set_current_tenant(tenant)
        TenantSettings.set(tenant, 'audit_log_retention_days', '10')

        # Create a log 80 days old (should survive minimum 90-day floor)
        eighty_day_log = AuditLog.objects.create(
            tenant=tenant, action='LOGIN', model_name='User',
        )
        AuditLog.objects.filter(id=eighty_day_log.id).update(
            created_at=timezone.now() - timedelta(days=80),
        )

        sweep_audit_logs()

        # 80 days is within 90-day floor, so it should NOT be deleted
        assert AuditLog.objects.filter(id=eighty_day_log.id).exists()

    def test_sweep_returns_deleted_count(self, public_tenant):
        from apps.nexus_core.tasks import sweep_audit_logs

        tenant = TenantFactory()
        old_log = AuditLog.objects.create(
            tenant=tenant, action='LOGIN', model_name='User',
        )
        AuditLog.objects.filter(id=old_log.id).update(
            created_at=timezone.now() - timedelta(days=400),
        )

        deleted = sweep_audit_logs()
        assert isinstance(deleted, int)
        assert deleted >= 1


# ══════════════════════════════════════════════════════════════
# 5. WRITE_AUDIT_LOG_ASYNC CELERY TASK
# ══════════════════════════════════════════════════════════════

class TestWriteAuditLogAsyncTask:

    def test_task_creates_audit_log_with_all_fields(self, public_tenant):
        from apps.nexus_core.tasks import write_audit_log_async

        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, first_name='Test', last_name='User')

        write_audit_log_async.apply(kwargs={
            'tenant_id': str(tenant.id),
            'user_id': str(user.id),
            'action': 'UPDATE',
            'log_type': 'data',
            'model_name': 'Order',
            'object_id': 'test-order-id',
            'resource_type': 'Order',
            'resource_label': 'NXS-2026-000001',
            'before_json': {'status': 'CONFIRMED'},
            'after_json': {'status': 'PACKED'},
        })

        log = AuditLog.objects.filter(
            tenant=tenant, action='UPDATE', resource_label='NXS-2026-000001'
        ).first()
        assert log is not None
        assert log.actor_name != ''
        assert log.log_type == 'data'
        assert log.before_json == {'status': 'CONFIRMED'}
        assert log.after_json == {'status': 'PACKED'}

    def test_legacy_create_audit_log_async_still_works(self, public_tenant):
        """Backward compatibility — old callers must not break."""
        from apps.nexus_core.tasks import create_audit_log_async

        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant)

        before_count = AuditLog.objects.filter(tenant=tenant).count()
        create_audit_log_async.apply(kwargs={
            'tenant_id': str(tenant.id),
            'user_id': str(user.id),
            'action': 'UPDATE',
            'model_name': 'Order',
            'object_id': 'test-id',
        })
        after_count = AuditLog.objects.filter(tenant=tenant).count()
        assert after_count == before_count + 1