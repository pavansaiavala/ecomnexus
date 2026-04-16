"""
Phase 1 tests — RBAC, MFA, Invites, Sessions, Security.
Covers: MOD-01 User Management + MOD-17 Security + MOD-22 Tenancy (quota/features).
"""
import hashlib
import secrets
from datetime import timedelta
from unittest.mock import MagicMock, patch

import pytest
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.nexus_core.managers import set_current_tenant
from apps.nexus_core.models import (
    AuditLog,
    FeatureFlag,
    MFABackupCode,
    Permission,
    RolePermission,
    SecurityAlert,
    SubscriptionPlan,
    Tenant,
    User,
    UserInvite,
    UserSession,
)
from apps.nexus_core.services.auth_service import AuthService
from apps.nexus_core.services.mfa_service import MFAService
from apps.nexus_core.services.security_service import SecurityService
from apps.nexus_core.tests.factories import TenantFactory, UserFactory

pytestmark = pytest.mark.django_db


def make_client(user):
    """Return an authenticated APIClient for the given user."""
    client = APIClient()
    token = RefreshToken.for_user(user)
    client.credentials(HTTP_AUTHORIZATION=f'Bearer {token.access_token}')
    return client


# ══════════════════════════════════════════════════════════════
# 1. USER MODEL EXTENSIONS
# ══════════════════════════════════════════════════════════════

class TestUserModelExtensions:

    def test_user_has_status_field(self, public_tenant):
        user = UserFactory()
        assert hasattr(user, 'status')
        assert user.status == 'ACTIVE'

    def test_user_has_mfa_fields(self, public_tenant):
        user = UserFactory()
        assert hasattr(user, 'mfa_enabled')
        assert user.mfa_enabled is False
        assert hasattr(user, 'mfa_secret_encrypted')

    def test_user_has_invite_token_fields(self, public_tenant):
        user = UserFactory()
        assert hasattr(user, 'invite_token_hash')
        assert hasattr(user, 'invite_expires_at')

    def test_user_has_failed_login_count(self, public_tenant):
        user = UserFactory()
        assert hasattr(user, 'failed_login_count')
        assert user.failed_login_count == 0

    def test_user_has_locked_until(self, public_tenant):
        user = UserFactory()
        assert hasattr(user, 'locked_until')
        assert user.locked_until is None

    def test_user_has_password_changed_at(self, public_tenant):
        user = UserFactory()
        assert hasattr(user, 'password_changed_at')


# ══════════════════════════════════════════════════════════════
# 2. TENANT EXTENSIONS
# ══════════════════════════════════════════════════════════════

class TestTenantExtensions:

    def test_tenant_has_branding_fields(self, public_tenant):
        tenant = TenantFactory()
        assert hasattr(tenant, 'brand_logo_url')
        assert hasattr(tenant, 'brand_primary_color')
        assert hasattr(tenant, 'platform_name_override')

    def test_tenant_has_quota_fields(self, public_tenant):
        tenant = TenantFactory()
        assert hasattr(tenant, 'max_users')
        assert hasattr(tenant, 'max_skus')
        assert hasattr(tenant, 'max_orders_per_month')
        assert tenant.max_users == 5
        assert tenant.max_skus == 500

    def test_tenant_has_plan_overrides(self, public_tenant):
        tenant = TenantFactory()
        assert hasattr(tenant, 'plan_overrides')
        assert tenant.plan_overrides == {}


# ══════════════════════════════════════════════════════════════
# 3. PERMISSION & ROLE PERMISSION
# ══════════════════════════════════════════════════════════════

class TestPermissionModel:

    def test_permission_codename_auto_set(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        perm = Permission.objects.create(
            tenant=tenant,
            module='orders',
            resource='order',
            action='read',
            description='View orders',
        )
        assert perm.codename == 'orders.order.read'

    def test_duplicate_codename_raises(self, public_tenant):
        from django.db import IntegrityError
        tenant = TenantFactory()
        set_current_tenant(tenant)
        Permission.objects.create(
            tenant=tenant, module='orders', resource='order',
            action='read', description='View orders',
        )
        with pytest.raises(Exception):  # IntegrityError from unique_together
            Permission.objects.create(
                tenant=tenant, module='orders', resource='order',
                action='read', description='Duplicate',
            )


class TestRolePermission:

    def test_role_permission_grant(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        perm = Permission.objects.create(
            tenant=tenant, module='orders', resource='order',
            action='read', description='View orders',
        )
        rp = RolePermission.objects.create(
            tenant=tenant, role='OPS_MANAGER', permission=perm, granted=True,
        )
        assert rp.granted is True
        assert rp.role == 'OPS_MANAGER'

    def test_check_permission_returns_true_when_granted(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, role='OPS_MANAGER')
        perm = Permission.objects.create(
            tenant=tenant, module='orders', resource='order',
            action='read', description='View orders',
        )
        RolePermission.objects.create(
            tenant=tenant, role='OPS_MANAGER', permission=perm, granted=True,
        )
        result = AuthService.check_permission(user, 'orders.order.read')
        assert result is True

    def test_check_permission_returns_false_when_not_granted(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, role='WAREHOUSE_OPERATOR')
        result = AuthService.check_permission(user, 'settings.tenant_settings.update')
        assert result is False

    def test_permission_cache_invalidated_on_role_change(self, public_tenant):
        from django.core.cache import cache
        tenant = TenantFactory()
        set_current_tenant(tenant)
        perm = Permission.objects.create(
            tenant=tenant, module='orders', resource='order',
            action='read', description='test',
        )
        RolePermission.objects.create(
            tenant=tenant, role='CSR', permission=perm, granted=True,
        )
        cache_key = f'perm:{tenant.id}:CSR'
        # Warm the cache
        user = UserFactory(tenant=tenant, role='CSR')
        AuthService.check_permission(user, 'orders.order.read')
        assert cache.get(cache_key) is not None
        # Invalidate
        AuthService.invalidate_permission_cache(tenant.id, 'CSR')
        assert cache.get(cache_key) is None


# ══════════════════════════════════════════════════════════════
# 4. AUTH SERVICE
# ══════════════════════════════════════════════════════════════

class TestAuthService:

    def test_authenticate_success(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, email='auth@test.com', password='pass123')
        result_user, error = AuthService.authenticate(
            email='auth@test.com', password='pass123', tenant=tenant
        )
        assert error is None
        assert result_user.id == user.id

    def test_authenticate_wrong_password(self, public_tenant):
        tenant = TenantFactory()
        UserFactory(tenant=tenant, email='wrong@test.com', password='correct')
        _, error = AuthService.authenticate('wrong@test.com', 'incorrect', tenant=tenant)
        assert error == 'INVALID_CREDENTIALS'

    def test_authenticate_increments_fail_counter(self, public_tenant):
        from django.core.cache import cache
        tenant = TenantFactory()
        UserFactory(tenant=tenant, email='fail@test.com', password='pass123')
        AuthService.authenticate('fail@test.com', 'wrongpass', tenant=tenant)
        key = f'login_fail:{tenant.id}:fail@test.com'
        assert cache.get(key) == 1

    def test_authenticate_locks_account_after_max_failures(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, email='lock@test.com', password='pass123')
        for _ in range(AuthService.MAX_FAILED_ATTEMPTS):
            AuthService.authenticate('lock@test.com', 'wrongpass', tenant=tenant)
        user.refresh_from_db()
        assert user.status == 'LOCKED'
        assert user.locked_until is not None
        assert user.locked_until > timezone.now()

    def test_authenticate_locked_returns_account_locked_error(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(
            tenant=tenant, email='locked@test.com', password='pass123',
            locked_until=timezone.now() + timedelta(minutes=30),
        )
        _, error = AuthService.authenticate('locked@test.com', 'pass123', tenant=tenant)
        assert error == 'ACCOUNT_LOCKED'

    def test_authenticate_creates_security_alert_on_lockout(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        UserFactory(tenant=tenant, email='alert@test.com', password='pass123')
        for _ in range(AuthService.MAX_FAILED_ATTEMPTS):
            AuthService.authenticate('alert@test.com', 'wrongpass', tenant=tenant)
        alerts = SecurityAlert.objects.filter(
            tenant=tenant, alert_type='BRUTE_FORCE'
        )
        assert alerts.count() == 1

    def test_authenticate_success_resets_fail_counter(self, public_tenant):
        from django.core.cache import cache
        tenant = TenantFactory()
        UserFactory(tenant=tenant, email='reset@test.com', password='pass123')
        AuthService.authenticate('reset@test.com', 'wrongpass', tenant=tenant)
        cache_key = f'login_fail:{tenant.id}:reset@test.com'
        assert cache.get(cache_key) == 1
        AuthService.authenticate('reset@test.com', 'pass123', tenant=tenant)
        assert cache.get(cache_key) is None

    def test_create_session_records_in_db(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant)
        access = 'fake_access_token_string'
        refresh = 'fake_refresh_token_string'
        session = AuthService.create_session(user, access, refresh)
        assert session.user == user
        assert session.is_active is True
        access_hash = hashlib.sha256(access.encode()).hexdigest()
        assert session.access_token_hash == access_hash

    def test_create_session_enforces_concurrent_limit(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant)
        sessions = []
        for i in range(AuthService.SESSION_LIMIT + 1):
            s = AuthService.create_session(user, f'access_{i}', f'refresh_{i}')
            sessions.append(s)
        active = UserSession.objects.filter(tenant=tenant, user=user, is_active=True).count()
        assert active == AuthService.SESSION_LIMIT

    def test_revoke_all_sessions(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant)
        for i in range(3):
            AuthService.create_session(user, f'a_{i}', f'r_{i}')
        AuthService.revoke_all_sessions(user)
        active = UserSession.objects.filter(tenant=tenant, user=user, is_active=True).count()
        assert active == 0


# ══════════════════════════════════════════════════════════════
# 5. INVITE SERVICE
# ══════════════════════════════════════════════════════════════

class TestInviteService:
    from apps.nexus_core.services.invite_service import InviteService

    def test_create_invite_returns_token(self, public_tenant):
        from apps.nexus_core.services.invite_service import InviteService
        tenant = TenantFactory()
        set_current_tenant(tenant)
        inviter = UserFactory(tenant=tenant, role='OWNER')
        invite, raw_token = InviteService.create_invite(
            tenant=tenant, email='new@test.com', role='READ_ONLY', invited_by=inviter,
        )
        assert invite.email == 'new@test.com'
        assert raw_token is not None
        assert len(raw_token) > 20
        # Token is hashed in DB
        expected_hash = hashlib.sha256(raw_token.encode()).hexdigest()
        assert invite.token_hash == expected_hash

    def test_invite_expires_in_72_hours(self, public_tenant):
        from apps.nexus_core.services.invite_service import InviteService
        tenant = TenantFactory()
        set_current_tenant(tenant)
        inviter = UserFactory(tenant=tenant, role='OWNER')
        invite, _ = InviteService.create_invite(
            tenant=tenant, email='exp@test.com', role='READ_ONLY', invited_by=inviter,
        )
        expected_expiry = timezone.now() + timedelta(hours=72)
        delta = abs((invite.expires_at - expected_expiry).total_seconds())
        assert delta < 10  # within 10 seconds

    def test_accept_invite_creates_user(self, public_tenant):
        from apps.nexus_core.services.invite_service import InviteService
        tenant = TenantFactory()
        set_current_tenant(tenant)
        inviter = UserFactory(tenant=tenant, role='OWNER')
        invite, raw_token = InviteService.create_invite(
            tenant=tenant, email='accept@test.com', role='CSR', invited_by=inviter,
        )
        user, error = InviteService.accept_invite(
            raw_token=raw_token,
            password='newpass123',
            first_name='New',
            last_name='User',
        )
        assert error is None
        assert user.email == 'accept@test.com'
        assert user.role == 'CSR'
        assert user.tenant == tenant
        invite.refresh_from_db()
        assert invite.accepted_at is not None

    def test_accept_invalid_token_returns_error(self, public_tenant):
        from apps.nexus_core.services.invite_service import InviteService
        user, error = InviteService.accept_invite(
            raw_token='completely_invalid_token_xyz',
            password='pass123',
            first_name='Test',
            last_name='User',
        )
        assert user is None
        assert error == 'INVALID_TOKEN'

    def test_accept_expired_invite_returns_error(self, public_tenant):
        from apps.nexus_core.services.invite_service import InviteService
        tenant = TenantFactory()
        set_current_tenant(tenant)
        inviter = UserFactory(tenant=tenant)
        raw_token = secrets.token_urlsafe(48)
        token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
        UserInvite.objects.create(
            tenant=tenant,
            email='expired@test.com',
            role='READ_ONLY',
            invited_by=inviter,
            token_hash=token_hash,
            expires_at=timezone.now() - timedelta(hours=1),  # already expired
        )
        user, error = InviteService.accept_invite(raw_token, 'pass123', 'Test', 'User')
        assert user is None
        assert error == 'TOKEN_EXPIRED'

    def test_second_invite_deactivates_first(self, public_tenant):
        from apps.nexus_core.services.invite_service import InviteService
        tenant = TenantFactory()
        set_current_tenant(tenant)
        inviter = UserFactory(tenant=tenant, role='OWNER')
        invite1, _ = InviteService.create_invite(
            tenant=tenant, email='dup@test.com', role='READ_ONLY', invited_by=inviter,
        )
        invite2, _ = InviteService.create_invite(
            tenant=tenant, email='dup@test.com', role='CSR', invited_by=inviter,
        )
        invite1.refresh_from_db()
        assert invite1.is_active is False
        assert invite2.is_active is True


# ══════════════════════════════════════════════════════════════
# 6. MFA SERVICE
# ══════════════════════════════════════════════════════════════

class TestMFAService:

    def test_generate_totp_secret_is_base32(self, public_tenant):
        secret = MFAService.generate_totp_secret()
        assert isinstance(secret, str)
        assert len(secret) >= 16

    def test_get_totp_uri_contains_email(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, email='mfa@test.com')
        secret = MFAService.generate_totp_secret()
        uri = MFAService.get_totp_uri(user, secret)
        assert 'mfa@test.com' in uri
        assert 'otpauth://totp/' in uri

    def test_enrol_mfa_with_valid_otp(self, public_tenant):
        import pyotp
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant)
        secret = MFAService.generate_totp_secret()
        valid_otp = pyotp.TOTP(secret).now()
        success, result = MFAService.enrol_mfa(user, valid_otp, secret)
        assert success is True
        assert isinstance(result, list)
        assert len(result) == MFAService.BACKUP_CODE_COUNT
        user.refresh_from_db()
        assert user.mfa_enabled is True

    def test_enrol_mfa_with_invalid_otp(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant)
        secret = MFAService.generate_totp_secret()
        success, error = MFAService.enrol_mfa(user, '000000', secret)
        assert success is False
        assert error == 'INVALID_OTP'

    def test_verify_totp_correct(self, public_tenant):
        import pyotp
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant)
        secret = MFAService.generate_totp_secret()
        _, _ = MFAService.enrol_mfa(user, pyotp.TOTP(secret).now(), secret)
        user.refresh_from_db()
        valid_otp = pyotp.TOTP(secret).now()
        assert MFAService.verify_totp(user, valid_otp) is True

    def test_verify_totp_wrong_code(self, public_tenant):
        import pyotp
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant)
        secret = MFAService.generate_totp_secret()
        _, _ = MFAService.enrol_mfa(user, pyotp.TOTP(secret).now(), secret)
        user.refresh_from_db()
        assert MFAService.verify_totp(user, '000000') is False

    def test_backup_code_single_use(self, public_tenant):
        import pyotp
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant)
        secret = MFAService.generate_totp_secret()
        _, backup_codes = MFAService.enrol_mfa(user, pyotp.TOTP(secret).now(), secret)
        code = backup_codes[0]
        assert MFAService.verify_backup_code(user, code) is True
        # Second use should fail
        assert MFAService.verify_backup_code(user, code) is False

    def test_disable_mfa_clears_secret(self, public_tenant):
        import pyotp
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant)
        secret = MFAService.generate_totp_secret()
        _, _ = MFAService.enrol_mfa(user, pyotp.TOTP(secret).now(), secret)
        user.refresh_from_db()
        assert user.mfa_enabled is True
        MFAService.disable_mfa(user)
        user.refresh_from_db()
        assert user.mfa_enabled is False
        assert user.mfa_secret_encrypted == ''


# ══════════════════════════════════════════════════════════════
# 7. SECURITY SERVICE (feature flags + quotas)
# ══════════════════════════════════════════════════════════════

class TestSecurityService:

    def test_starter_plan_feature_disabled(self, public_tenant):
        tenant = TenantFactory(plan='STARTER')
        assert SecurityService.is_feature_enabled(tenant, 'multi_warehouse') is False
        assert SecurityService.is_feature_enabled(tenant, 'b2b_orders') is False

    def test_growth_plan_features_enabled(self, public_tenant):
        tenant = TenantFactory(plan='GROWTH')
        assert SecurityService.is_feature_enabled(tenant, 'multi_warehouse') is True
        assert SecurityService.is_feature_enabled(tenant, 'api_access') is True

    def test_enterprise_plan_all_features(self, public_tenant):
        tenant = TenantFactory(plan='ENTERPRISE')
        assert SecurityService.is_feature_enabled(tenant, 'white_label_branding') is True
        assert SecurityService.is_feature_enabled(tenant, 'sso_integration') is True

    def test_plan_override_takes_precedence(self, public_tenant):
        tenant = TenantFactory(plan='STARTER', plan_overrides={'multi_warehouse': True})
        assert SecurityService.is_feature_enabled(tenant, 'multi_warehouse') is True

    def test_feature_result_cached_in_redis(self, public_tenant):
        from django.core.cache import cache
        tenant = TenantFactory(plan='GROWTH')
        cache.delete(f'features:{tenant.id}')
        SecurityService.is_feature_enabled(tenant, 'api_access')
        cached = cache.get(f'features:{tenant.id}')
        assert cached is not None
        assert 'api_access' in cached

    def test_feature_cache_invalidated(self, public_tenant):
        from django.core.cache import cache
        tenant = TenantFactory(plan='GROWTH')
        SecurityService.is_feature_enabled(tenant, 'api_access')
        SecurityService.invalidate_feature_cache(tenant.id)
        assert cache.get(f'features:{tenant.id}') is None

    def test_user_quota_check(self, public_tenant):
        tenant = TenantFactory(max_users=2)
        set_current_tenant(tenant)
        UserFactory(tenant=tenant, email='u1@test.com')
        within, current, limit = SecurityService.check_quota(tenant, 'users')
        assert limit == 2
        assert current >= 1


# ══════════════════════════════════════════════════════════════
# 8. API ENDPOINT TESTS
# ══════════════════════════════════════════════════════════════

class TestInviteAPIEndpoints:

    def test_invite_create_requires_owner_role(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, role='READ_ONLY')
        client = make_client(user)
        resp = client.post('/api/auth/invite/', {'email': 'x@test.com', 'role': 'READ_ONLY'})
        assert resp.status_code == 403

    def test_invite_create_success_for_owner(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, role='OWNER')
        client = make_client(user)
        resp = client.post('/api/auth/invite/', {'email': 'new@test.com', 'role': 'CSR'})
        assert resp.status_code == 201
        assert 'invite_id' in resp.data

    def test_invite_accept_creates_user(self, public_tenant):
        from apps.nexus_core.services.invite_service import InviteService
        tenant = TenantFactory()
        set_current_tenant(tenant)
        inviter = UserFactory(tenant=tenant, role='OWNER')
        invite, raw_token = InviteService.create_invite(
            tenant=tenant, email='api_accept@test.com', role='CSR', invited_by=inviter,
        )
        client = APIClient()
        resp = client.post('/api/auth/invite/accept/', {
            'token': raw_token,
            'password': 'Newpass123!',
            'first_name': 'API',
            'last_name': 'User',
        })
        assert resp.status_code == 201
        assert User.objects.filter(email='api_accept@test.com').exists()

    def test_invite_accept_invalid_token_returns_400(self, public_tenant):
        client = APIClient()
        resp = client.post('/api/auth/invite/accept/', {
            'token': 'invalid_token',
            'password': 'pass123456',
            'first_name': 'A',
            'last_name': 'B',
        })
        assert resp.status_code == 400


class TestPasswordChangeEndpoint:

    def test_password_change_success(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, password='oldpassword123')
        client = make_client(user)
        resp = client.post('/api/auth/password/change/', {
            'current_password': 'oldpassword123',
            'new_password': 'newpassword456',
            'new_password_confirm': 'newpassword456',
        })
        assert resp.status_code == 200

    def test_password_change_wrong_current_returns_400(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, password='correct123')
        client = make_client(user)
        resp = client.post('/api/auth/password/change/', {
            'current_password': 'wrong',
            'new_password': 'newpass456',
            'new_password_confirm': 'newpass456',
        })
        assert resp.status_code == 400

    def test_password_change_mismatch_returns_400(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, password='correct123')
        client = make_client(user)
        resp = client.post('/api/auth/password/change/', {
            'current_password': 'correct123',
            'new_password': 'newpass456',
            'new_password_confirm': 'different789',
        })
        assert resp.status_code == 400


class TestSessionEndpoints:

    def test_session_list_returns_active_sessions(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant)
        AuthService.create_session(user, 'token1', 'refresh1')
        client = make_client(user)
        resp = client.get('/api/auth/sessions/')
        assert resp.status_code == 200
        assert isinstance(resp.data, list)

    def test_session_delete_all_revokes(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant)
        AuthService.create_session(user, 'a', 'r')
        client = make_client(user)
        resp = client.delete('/api/auth/sessions/')
        assert resp.status_code == 200
        active = UserSession.objects.filter(tenant=tenant, user=user, is_active=True)
        assert active.count() == 0


class TestSecurityAlertEndpoint:

    def test_security_alert_list_accessible_by_owner(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, role='OWNER')
        client = make_client(user)
        resp = client.get('/api/security-alerts/')
        assert resp.status_code == 200

    def test_security_alert_list_denied_for_read_only(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, role='READ_ONLY')
        client = make_client(user)
        resp = client.get('/api/security-alerts/')
        assert resp.status_code == 403


class TestPermissionEndpoints:

    def test_permission_list_accessible_by_owner(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, role='OWNER')
        client = make_client(user)
        resp = client.get('/api/permissions/')
        assert resp.status_code == 200

    def test_role_permission_create(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, role='OWNER')
        perm = Permission.objects.create(
            tenant=tenant, module='orders', resource='order', action='read',
        )
        client = make_client(user)
        resp = client.post('/api/role-permissions/', {
            'role': 'WAREHOUSE_OPERATOR',
            'permission': str(perm.id),
            'granted': True,
        })
        assert resp.status_code == 201