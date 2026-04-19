"""
AUTH HARDENING TESTS — PROMPT-01
Closes: AUTH-001 (account lockout bypass), SEC-100/101 (login/failed-login not audited),
        AUTH-009 (inactive user), AUTH-014 (suspended tenant)

Tests:
  1. 5 failed logins → 6th returns 429 ACCOUNT_LOCKED
  2. Successful login → AuditLog entry exists (action=LOGIN)
  3. Failed login for non-existent email → AuditLog entry exists with actor_email set
  4. Inactive user → 403 ACCOUNT_INACTIVE
  5. Suspended tenant → 403 TENANT_SUSPENDED
"""

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from apps.nexus_core.models import AuditLog, SecurityAlert, User
from apps.nexus_core.services.auth_service import AuthService

from .factories import TenantFactory, UserFactory

pytestmark = pytest.mark.django_db


LOGIN_URL = '/api/auth/login/'


def _clear_lockout(email, tenant):
    """Helper: clear Redis fail counter between test attempts."""
    tenant_id = tenant.id if tenant else 'global'
    cache.delete(f'login_fail:{tenant_id}:{email}')


# ──────────────────────────────────────────────────────────────────────────────
# 1. Account lockout — 5 failures → 6th returns HTTP 429
# ──────────────────────────────────────────────────────────────────────────────

class TestAccountLockout:

    def test_sixth_failed_attempt_returns_429(self, public_tenant):
        tenant = TenantFactory()
        email = 'lockout_test@nexus.test'
        UserFactory(
            tenant=tenant,
            email=email,
            password='correctpass123',
        )
        client = APIClient()

        # Clear any leftover state
        _clear_lockout(email, tenant)

        # Attempts 1-5: wrong password
        for i in range(AuthService.MAX_FAILED_ATTEMPTS):
            resp = client.post(LOGIN_URL, {'email': email, 'password': 'wrongpass'})
            # First 4 should be 401; 5th triggers lock (may also be 401 or 429 depending on order)
            assert resp.status_code in (401, 429), (
                f'Attempt {i + 1}: expected 401 or 429, got {resp.status_code}'
            )

        # Attempt 6: should be locked
        resp = client.post(LOGIN_URL, {'email': email, 'password': 'wrongpass'})
        assert resp.status_code == 429, (
            f'Expected 429 on attempt 6, got {resp.status_code}: {resp.data}'
        )
        assert resp.data['error']['code'] == 'ACCOUNT_LOCKED'
        assert 'retry_after_seconds' in resp.data['error']

    def test_locked_account_correct_password_still_429(self, public_tenant):
        """Even with correct password, a locked account must return 429."""
        tenant = TenantFactory()
        email = 'lockout_correct@nexus.test'
        user = UserFactory(
            tenant=tenant,
            email=email,
            password='correctpass123',
        )
        client = APIClient()
        _clear_lockout(email, tenant)

        # Exhaust attempts
        for _ in range(AuthService.MAX_FAILED_ATTEMPTS):
            client.post(LOGIN_URL, {'email': email, 'password': 'wrongpass'})

        # Now try correct password — should still be locked
        resp = client.post(LOGIN_URL, {'email': email, 'password': 'correctpass123'})
        assert resp.status_code == 429
        assert resp.data['error']['code'] == 'ACCOUNT_LOCKED'

    def test_lockout_creates_security_alert(self, public_tenant):
        """Locking an account must create a SecurityAlert(alert_type=BRUTE_FORCE, severity=MEDIUM)."""
        tenant = TenantFactory()
        email = 'lockout_alert@nexus.test'
        UserFactory(tenant=tenant, email=email, password='pass123')
        client = APIClient()
        _clear_lockout(email, tenant)

        initial_alerts = SecurityAlert.objects.filter(tenant=tenant, alert_type='BRUTE_FORCE').count()

        for _ in range(AuthService.MAX_FAILED_ATTEMPTS):
            client.post(LOGIN_URL, {'email': email, 'password': 'wrongpass'})

        new_alerts = SecurityAlert.objects.filter(tenant=tenant, alert_type='BRUTE_FORCE').count()
        assert new_alerts > initial_alerts, 'Expected a BRUTE_FORCE SecurityAlert to be created'

        alert = SecurityAlert.objects.filter(tenant=tenant, alert_type='BRUTE_FORCE').latest('created_at')
        assert alert.severity == 'MEDIUM', f'Expected severity MEDIUM, got {alert.severity}'

    def test_lockout_creates_account_locked_audit_log(self, public_tenant):
        """Locking must write an ACCOUNT_LOCKED AuditLog entry."""
        tenant = TenantFactory()
        email = 'lockout_audit@nexus.test'
        UserFactory(tenant=tenant, email=email, password='pass123')
        client = APIClient()
        _clear_lockout(email, tenant)

        for _ in range(AuthService.MAX_FAILED_ATTEMPTS):
            client.post(LOGIN_URL, {'email': email, 'password': 'wrongpass'})

        locked_logs = AuditLog.objects.filter(
            tenant=tenant, action='ACCOUNT_LOCKED'
        )
        assert locked_logs.exists(), 'Expected ACCOUNT_LOCKED AuditLog entry'


# ──────────────────────────────────────────────────────────────────────────────
# 2. Successful login → AuditLog(action='LOGIN')
# ──────────────────────────────────────────────────────────────────────────────

class TestSuccessfulLoginAudit:

    def test_successful_login_writes_audit_log(self, public_tenant):
        tenant = TenantFactory()
        email = 'audit_success@nexus.test'
        UserFactory(tenant=tenant, email=email, password='mypassword')
        client = APIClient()
        _clear_lockout(email, tenant)

        before_count = AuditLog.objects.filter(tenant=tenant, action='LOGIN').count()
        resp = client.post(LOGIN_URL, {'email': email, 'password': 'mypassword'})
        assert resp.status_code == 200, f'Expected 200, got {resp.status_code}: {resp.data}'

        after_count = AuditLog.objects.filter(tenant=tenant, action='LOGIN').count()
        assert after_count == before_count + 1, 'Expected exactly one new LOGIN AuditLog entry'

    def test_successful_login_audit_log_has_user_and_email(self, public_tenant):
        tenant = TenantFactory()
        email = 'audit_fields@nexus.test'
        user = UserFactory(tenant=tenant, email=email, password='mypassword')
        client = APIClient()
        _clear_lockout(email, tenant)

        client.post(LOGIN_URL, {'email': email, 'password': 'mypassword'})

        log = AuditLog.objects.filter(tenant=tenant, action='LOGIN').latest('created_at')
        assert log.user == user, 'AuditLog.user should be the authenticated user'
        assert log.actor_email == email, f'AuditLog.actor_email should be {email!r}, got {log.actor_email!r}'

    def test_successful_login_returns_jwt_pair(self, public_tenant):
        tenant = TenantFactory()
        email = 'jwt_pair@nexus.test'
        UserFactory(tenant=tenant, email=email, password='pass123')
        client = APIClient()
        _clear_lockout(email, tenant)

        resp = client.post(LOGIN_URL, {'email': email, 'password': 'pass123'})
        assert resp.status_code == 200
        assert 'access' in resp.data
        assert 'refresh' in resp.data


# ──────────────────────────────────────────────────────────────────────────────
# 3. Failed login for non-existent email → AuditLog with actor_email set
# ──────────────────────────────────────────────────────────────────────────────

class TestFailedLoginAudit:

    def test_failed_login_unknown_email_writes_audit_log(self, public_tenant):
        tenant = TenantFactory()
        ghost_email = 'nobody_here@nexus.test'
        client = APIClient()

        before_count = AuditLog.objects.filter(tenant=tenant, action='LOGIN_FAILED').count()
        resp = client.post(LOGIN_URL, {'email': ghost_email, 'password': 'guess'})
        assert resp.status_code == 401

        after_count = AuditLog.objects.filter(tenant=tenant, action='LOGIN_FAILED').count()
        assert after_count == before_count + 1, 'Expected a LOGIN_FAILED AuditLog for unknown email'

    def test_failed_login_audit_has_actor_email(self, public_tenant):
        tenant = TenantFactory()
        ghost_email = 'ghost_actor@nexus.test'
        client = APIClient()

        client.post(LOGIN_URL, {'email': ghost_email, 'password': 'wrongpass'})

        log = AuditLog.objects.filter(
            tenant=tenant, action='LOGIN_FAILED'
        ).latest('created_at')
        assert log.actor_email == ghost_email, (
            f'Expected actor_email={ghost_email!r}, got {log.actor_email!r}'
        )
        assert log.user is None, 'AuditLog.user should be None for unknown email'

    def test_failed_login_known_email_wrong_password_writes_audit(self, public_tenant):
        tenant = TenantFactory()
        email = 'known_wrong@nexus.test'
        user = UserFactory(tenant=tenant, email=email, password='correct')
        client = APIClient()
        _clear_lockout(email, tenant)

        before_count = AuditLog.objects.filter(tenant=tenant, action='LOGIN_FAILED').count()
        resp = client.post(LOGIN_URL, {'email': email, 'password': 'WRONG'})
        assert resp.status_code == 401

        after_count = AuditLog.objects.filter(tenant=tenant, action='LOGIN_FAILED').count()
        assert after_count == before_count + 1

        log = AuditLog.objects.filter(tenant=tenant, action='LOGIN_FAILED').latest('created_at')
        assert log.actor_email == email
        assert log.user == user


# ──────────────────────────────────────────────────────────────────────────────
# 4. Inactive user → 403 ACCOUNT_INACTIVE
# ──────────────────────────────────────────────────────────────────────────────

class TestInactiveUser:

    def test_inactive_user_returns_403(self, public_tenant):
        tenant = TenantFactory()
        email = 'inactive_user@nexus.test'
        UserFactory(
            tenant=tenant,
            email=email,
            password='pass123',
            is_active=False,
        )
        client = APIClient()

        resp = client.post(LOGIN_URL, {'email': email, 'password': 'pass123'})
        assert resp.status_code == 403, f'Expected 403, got {resp.status_code}: {resp.data}'
        assert resp.data['error']['code'] == 'ACCOUNT_INACTIVE'

    def test_inactive_user_correct_password_still_blocked(self, public_tenant):
        """Inactive status must block login even if credentials are correct."""
        tenant = TenantFactory()
        email = 'inactive_correct@nexus.test'
        UserFactory(tenant=tenant, email=email, password='correctpass', is_active=False)
        client = APIClient()

        resp = client.post(LOGIN_URL, {'email': email, 'password': 'correctpass'})
        assert resp.status_code == 403
        assert resp.data['error']['code'] == 'ACCOUNT_INACTIVE'


# ──────────────────────────────────────────────────────────────────────────────
# 5. Suspended tenant → 403 TENANT_SUSPENDED
# ──────────────────────────────────────────────────────────────────────────────

class TestSuspendedTenant:

    def test_suspended_tenant_returns_403(self, public_tenant):
        tenant = TenantFactory(is_active=False)
        email = 'suspended_tenant@nexus.test'
        UserFactory(tenant=tenant, email=email, password='pass123', is_active=True)
        client = APIClient()

        resp = client.post(LOGIN_URL, {'email': email, 'password': 'pass123'})
        assert resp.status_code == 403, f'Expected 403, got {resp.status_code}: {resp.data}'
        assert resp.data['error']['code'] == 'TENANT_SUSPENDED'

    def test_suspended_tenant_blocks_valid_credentials(self, public_tenant):
        """Even perfectly valid user credentials must be rejected when tenant is suspended."""
        tenant = TenantFactory(is_active=False)
        email = 'valid_but_suspended@nexus.test'
        UserFactory(tenant=tenant, email=email, password='goodpass', is_active=True)
        client = APIClient()

        resp = client.post(LOGIN_URL, {'email': email, 'password': 'goodpass'})
        assert resp.status_code == 403
        assert resp.data['error']['code'] == 'TENANT_SUSPENDED'


# ──────────────────────────────────────────────────────────────────────────────
# AuthService unit-level tests (no HTTP — exercise service directly)
# ──────────────────────────────────────────────────────────────────────────────

class TestAuthServiceDirect:

    def test_authenticate_returns_user_on_success(self, public_tenant):
        tenant = TenantFactory()
        email = 'direct_ok@nexus.test'
        user = UserFactory(tenant=tenant, email=email, password='pw123')
        _clear_lockout(email, tenant)

        result_user, error = AuthService.authenticate(
            email=email, password='pw123', tenant=tenant,
        )
        assert error is None
        assert result_user == user

    def test_authenticate_returns_invalid_credentials_on_wrong_password(self, public_tenant):
        tenant = TenantFactory()
        email = 'direct_wrong@nexus.test'
        UserFactory(tenant=tenant, email=email, password='pw123')
        _clear_lockout(email, tenant)

        _, error = AuthService.authenticate(email=email, password='BAD', tenant=tenant)
        assert error == 'INVALID_CREDENTIALS'

    def test_authenticate_returns_account_inactive(self, public_tenant):
        tenant = TenantFactory()
        email = 'direct_inactive@nexus.test'
        UserFactory(tenant=tenant, email=email, password='pw123', is_active=False)

        _, error = AuthService.authenticate(email=email, password='pw123', tenant=tenant)
        assert error == 'ACCOUNT_INACTIVE'

    def test_authenticate_returns_tenant_suspended(self, public_tenant):
        tenant = TenantFactory(is_active=False)
        email = 'direct_suspended@nexus.test'
        UserFactory(tenant=tenant, email=email, password='pw123')

        _, error = AuthService.authenticate(email=email, password='pw123', tenant=tenant)
        assert error == 'TENANT_SUSPENDED'

    def test_authenticate_returns_account_locked_after_max_attempts(self, public_tenant):
        tenant = TenantFactory()
        email = 'direct_lockout@nexus.test'
        UserFactory(tenant=tenant, email=email, password='pw123')
        _clear_lockout(email, tenant)

        for _ in range(AuthService.MAX_FAILED_ATTEMPTS):
            AuthService.authenticate(email=email, password='WRONG', tenant=tenant)

        _, error = AuthService.authenticate(email=email, password='WRONG', tenant=tenant)
        assert error == 'ACCOUNT_LOCKED'
