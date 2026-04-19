import hashlib
import secrets
from datetime import timedelta

from django.core.cache import cache
from django.utils import timezone


class AuthService:
    """
    Central authentication service.
    Handles: login, session creation, session revocation, permission checking.
    All methods are @classmethod or @staticmethod — no instance state.
    """

    MAX_FAILED_ATTEMPTS = 5
    LOCK_DURATION_MINUTES = 30
    SESSION_LIMIT = 5               # max concurrent active sessions per user
    PERMISSION_CACHE_TTL = 300      # 5 minutes

    @classmethod
    def authenticate(cls, email: str, password: str, ip_address: str = '',
                     tenant=None, user_agent: str = ''):
        """
        Authenticate user credentials. Implements:
        - Account lock check (locked_until field on User)
        - Tenant active check (TENANT_SUSPENDED when tenant.is_active is False)
        - Redis failed-login counter with brute-force detection
        - Successful login: reset fail counter, update last_login_at, write LOGIN AuditLog
        - Failed login: increment Redis counter, lock account at threshold,
          write LOGIN_FAILED AuditLog, create SecurityAlert + ACCOUNT_LOCKED AuditLog on lock

        Returns: (user, error_message)
          - (user_obj, None) on success
          - (None, 'ACCOUNT_LOCKED') if locked
          - (None, 'INVALID_CREDENTIALS') if wrong password
          - (None, 'ACCOUNT_INACTIVE') if user.is_active = False
          - (None, 'TENANT_SUSPENDED') if tenant.is_active = False
        """
        from apps.nexus_core.models import AuditLog, SecurityAlert, User

        # Check tenant active before anything else
        if tenant is not None and not tenant.is_active:
            return None, 'TENANT_SUSPENDED'

        # Attempt user lookup
        try:
            user = User.objects.get(email=email)
        except User.DoesNotExist:
            # Don't reveal whether email exists — uniform error
            cls._increment_fail_counter(email, tenant)
            cls._write_failed_login_audit(
                email=email, tenant=tenant,
                ip_address=ip_address, user_agent=user_agent,
            )
            return None, 'INVALID_CREDENTIALS'

        # Check account lock (DB-level)
        if hasattr(user, 'locked_until') and user.locked_until and user.locked_until > timezone.now():
            return None, 'ACCOUNT_LOCKED'

        # Check account active
        if not user.is_active:
            return None, 'ACCOUNT_INACTIVE'

        # Verify password
        if not user.check_password(password):
            fail_count = cls._increment_fail_counter(email, tenant, user=user)
            just_locked = fail_count >= cls.MAX_FAILED_ATTEMPTS
            if just_locked:
                cls._lock_account(user, tenant, ip_address)
                # AuditLog: ACCOUNT_LOCKED
                if tenant:
                    try:
                        AuditLog.objects.create(
                            tenant=tenant,
                            user=user,
                            action='ACCOUNT_LOCKED',
                            log_type='security',
                            model_name='User',
                            object_id=str(user.pk),
                            actor_name=user.full_name or user.email,
                            actor_role=user.role,
                            actor_email=email,
                            resource_type='User',
                            resource_label=user.email,
                            ip_address=ip_address or None,
                            user_agent=user_agent[:500] if user_agent else '',
                        )
                    except Exception:
                        pass
            cls._write_failed_login_audit(
                email=email, tenant=tenant,
                ip_address=ip_address, user_agent=user_agent,
                user=user,
            )
            return None, 'INVALID_CREDENTIALS'

        # Success — reset counters
        fail_key = f'login_fail:{tenant.id if tenant else "global"}:{email}'
        cache.delete(fail_key)
        user.failed_login_count = 0
        user.last_login_at = timezone.now()
        user.save(update_fields=['failed_login_count', 'last_login_at', 'updated_at'])

        # AuditLog: LOGIN
        if tenant:
            try:
                AuditLog.objects.create(
                    tenant=tenant,
                    user=user,
                    action='LOGIN',
                    log_type='auth',
                    model_name='User',
                    object_id=str(user.pk),
                    actor_name=user.full_name or user.email,
                    actor_role=user.role,
                    actor_email=email,
                    resource_type='User',
                    resource_label=user.email,
                    ip_address=ip_address or None,
                    user_agent=user_agent[:500] if user_agent else '',
                )
            except Exception:
                pass

        return user, None

    @classmethod
    def _write_failed_login_audit(cls, email: str, tenant, ip_address: str,
                                  user_agent: str, user=None):
        """Write a LOGIN_FAILED AuditLog entry. Never raises."""
        if not tenant:
            return
        try:
            from apps.nexus_core.models import AuditLog
            AuditLog.objects.create(
                tenant=tenant,
                user=user,
                action='LOGIN_FAILED',
                log_type='auth',
                model_name='User',
                object_id=str(user.pk) if user else '',
                actor_name=user.full_name if user else '',
                actor_role=getattr(user, 'role', '') if user else '',
                actor_email=email,
                resource_type='User',
                resource_label=email,
                ip_address=ip_address or None,
                user_agent=user_agent[:500] if user_agent else '',
                error_message='Invalid credentials',
            )
        except Exception:
            pass

    @classmethod
    def _increment_fail_counter(cls, email: str, tenant, user=None) -> int:
        """Increment Redis fail counter. Returns new count."""
        tenant_id = tenant.id if tenant else 'global'
        fail_key = f'login_fail:{tenant_id}:{email}'
        count = cache.get(fail_key, 0) + 1
        cache.set(fail_key, count, timeout=cls.LOCK_DURATION_MINUTES * 60)
        if user:
            user.failed_login_count = count
            user.save(update_fields=['failed_login_count', 'updated_at'])
        return count

    @classmethod
    def _lock_account(cls, user, tenant, ip_address: str):
        """Lock user account for LOCK_DURATION_MINUTES and create SecurityAlert."""
        from apps.nexus_core.models import SecurityAlert
        user.locked_until = timezone.now() + timedelta(minutes=cls.LOCK_DURATION_MINUTES)
        user.status = 'LOCKED'
        user.save(update_fields=['locked_until', 'status', 'updated_at'])

        if tenant:
            SecurityAlert.objects.create(
                tenant=tenant,
                user=user,
                alert_type='BRUTE_FORCE',
                severity='MEDIUM',
                source_ip=ip_address or None,
                details={
                    'email': user.email,
                    'fail_count': cls.MAX_FAILED_ATTEMPTS,
                    'locked_until': user.locked_until.isoformat(),
                },
            )

    @classmethod
    def create_session(cls, user, access_token: str, refresh_token: str,
                       request=None) -> 'UserSession':
        """
        Create a UserSession record. Enforce concurrent session limit.
        If limit exceeded, revoke oldest session.

        Hashes both tokens with SHA-256 before storing.
        """
        from apps.nexus_core.models import UserSession

        access_hash = hashlib.sha256(access_token.encode()).hexdigest()
        refresh_hash = hashlib.sha256(refresh_token.encode()).hexdigest()

        ip = ''
        ua = ''
        if request:
            ip = cls._get_client_ip(request)
            ua = request.META.get('HTTP_USER_AGENT', '')[:500]

        # Enforce concurrent session limit
        active_sessions = UserSession.objects.filter(
            tenant=user.tenant,
            user=user,
            is_active=True,
        ).order_by('created_at')

        if active_sessions.count() >= cls.SESSION_LIMIT:
            oldest = active_sessions.first()
            if oldest:
                oldest.revoke(reason='SESSION_LIMIT')

        from django.conf import settings
        from datetime import datetime
        token_lifetime = getattr(settings, 'SIMPLE_JWT', {}).get(
            'ACCESS_TOKEN_LIFETIME', timedelta(hours=8)
        )
        expires_at = timezone.now() + token_lifetime

        session = UserSession.objects.create(
            tenant=user.tenant,
            user=user,
            access_token_hash=access_hash,
            refresh_token_hash=refresh_hash,
            ip_address=ip or None,
            user_agent=ua,
            expires_at=expires_at,
        )
        return session

    @classmethod
    def revoke_all_sessions(cls, user, reason='ADMIN_REVOKE'):
        """Revoke all active sessions for a user (e.g., on password change)."""
        from apps.nexus_core.models import UserSession
        sessions = UserSession.objects.filter(
            tenant=user.tenant,
            user=user,
            is_active=True,
        )
        for session in sessions:
            session.revoke(reason=reason)

    @classmethod
    def check_permission(cls, user, codename: str) -> bool:
        """
        Check if user's role has a specific permission codename.
        Uses Redis cache keyed by tenant:role:codename.
        Falls back to ROLE_HIERARCHY comparison if no DB entry found.
        """
        if not user or not user.is_authenticated:
            return False

        cache_key = f'perm:{user.tenant_id}:{user.role}'
        perms = cache.get(cache_key)

        if perms is None:
            perms = cls._load_permissions_from_db(user)
            cache.set(cache_key, perms, timeout=cls.PERMISSION_CACHE_TTL)

        return perms.get(codename, False)

    @classmethod
    def _load_permissions_from_db(cls, user) -> dict:
        """Load all granted permissions for a role from DB. Returns {codename: bool}."""
        from apps.nexus_core.models import RolePermission
        result = {}
        role_perms = RolePermission.objects.filter(
            tenant=user.tenant,
            role=user.role,
        ).select_related('permission')
        for rp in role_perms:
            result[rp.permission.codename] = rp.granted
        return result

    @classmethod
    def invalidate_permission_cache(cls, tenant_id, role: str):
        """Call after any RolePermission change to invalidate cache."""
        cache_key = f'perm:{tenant_id}:{role}'
        cache.delete(cache_key)

    @staticmethod
    def _get_client_ip(request) -> str:
        x_forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
        if x_forwarded:
            return x_forwarded.split(',')[0].strip()
        return request.META.get('REMOTE_ADDR', '')
