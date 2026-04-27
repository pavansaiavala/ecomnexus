import hashlib
import json
import secrets
import uuid
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import IntegrityError, models
from django.utils import timezone
from django_tenants.models import DomainMixin, TenantMixin

from .managers import NexusTenantManager

# ─── Tenant ─────────────────────────────────────────────────

class Tenant(TenantMixin):
    PLAN_CHOICES = [
        ('STARTER', 'Starter'),
        ('GROWTH', 'Growth'),
        ('BUSINESS', 'Business'),
        ('ENTERPRISE', 'Enterprise'),
    ]
    REGION_CHOICES = [
        ('INDIA', 'India'),
        ('MIDDLE_EAST', 'Middle East'),
        ('GLOBAL', 'Global'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=255)
    plan = models.CharField(max_length=50, choices=PLAN_CHOICES, default='STARTER')
    region = models.CharField(max_length=50, choices=REGION_CHOICES, default='INDIA')
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    onboarded_at = models.DateTimeField(null=True, blank=True)
    timezone = models.CharField(max_length=100, default='Asia/Kolkata')
    currency = models.CharField(max_length=3, default='INR')
    auto_create_schema = models.BooleanField(default=True)
    # Phase 1: Tenancy Extension
    plan_overrides = models.JSONField(default=dict, blank=True)
    brand_logo_url = models.URLField(max_length=1000, blank=True)
    brand_primary_color = models.CharField(max_length=7, blank=True)
    platform_name_override = models.CharField(max_length=100, blank=True)
    email_from_name = models.CharField(max_length=100, blank=True, default='')
    max_users = models.IntegerField(default=5)
    max_skus = models.IntegerField(default=500)
    max_orders_per_month = models.IntegerField(default=1000)

    class Meta:
        app_label = 'nexus_core'

    def __str__(self):
        return self.name


# ─── Domain ─────────────────────────────────────────────────

class Domain(DomainMixin):
    class Meta:
        app_label = 'nexus_core'

    def __str__(self):
        return self.domain


# ─── NexusBaseModel (abstract) ──────────────────────────────

class NexusBaseModel(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(
        'nexus_core.Tenant', on_delete=models.CASCADE, db_index=True
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='+'
    )
    is_deleted = models.BooleanField(default=False, db_index=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    objects = NexusTenantManager()

    class Meta:
        abstract = True

    def soft_delete(self, user=None):
        """Soft-delete this record and create an AuditLog entry."""
        self.is_deleted = True
        self.deleted_at = timezone.now()
        self.save(update_fields=['is_deleted', 'deleted_at', 'updated_at'])

        AuditLog.objects.create(
            tenant=self.tenant,
            user=user,
            action='SOFT_DELETE',
            model_name=self.__class__.__name__,
            object_id=str(self.pk),
        )


# ─── User ───────────────────────────────────────────────────

class UserManager(BaseUserManager):
    def create_user(self, email, password=None, **extra_fields):
        if not email:
            raise ValueError('Email is required')
        email = self.normalize_email(email)
        user = self.model(email=email, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)
        extra_fields.setdefault('role', 'OWNER')
        if extra_fields.get('is_staff') is not True:
            raise ValueError('Superuser must have is_staff=True.')
        if extra_fields.get('is_superuser') is not True:
            raise ValueError('Superuser must have is_superuser=True.')
        return self.create_user(email, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    ROLE_CHOICES = [
        ('OWNER', 'Owner'),
        ('SUPER_ADMIN', 'Super Admin'),
        ('OPS_MANAGER', 'Ops Manager'),
        ('WAREHOUSE_OPERATOR', 'Warehouse Operator'),
        ('CSR', 'Customer Service Representative'),
        ('FINANCE_MANAGER', 'Finance Manager'),
        ('MARKETING', 'Marketing'),
        ('IT_ADMIN', 'IT Admin'),
        ('READ_ONLY', 'Read Only'),
        ('VENDOR', 'Vendor Portal User'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(
        Tenant, on_delete=models.CASCADE, null=True, blank=True
    )
    email = models.EmailField(unique=True)
    phone = models.CharField(max_length=20, blank=True)
    first_name = models.CharField(max_length=150, blank=True)
    last_name = models.CharField(max_length=150, blank=True)
    role = models.CharField(max_length=50, choices=ROLE_CHOICES, default='READ_ONLY')
    vendor = models.ForeignKey(
        'nexus_vendors.Vendor',
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='portal_users',
        help_text='Set only for VENDOR role users — links to their Vendor record',
    )
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    is_settings_admin = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    last_login_at = models.DateTimeField(null=True, blank=True)
    # Phase 1: RBAC & Security
    status = models.CharField(
        max_length=20,
        choices=[('ACTIVE', 'Active'), ('INACTIVE', 'Inactive'), ('LOCKED', 'Locked'), ('INVITED', 'Invited')],
        default='ACTIVE',
    )
    invite_token_hash = models.CharField(max_length=128, blank=True)
    invite_expires_at = models.DateTimeField(null=True, blank=True)
    mfa_enabled = models.BooleanField(default=False)
    mfa_secret_encrypted = models.TextField(blank=True)
    failed_login_count = models.IntegerField(default=0)
    locked_until = models.DateTimeField(null=True, blank=True)
    password_changed_at = models.DateTimeField(null=True, blank=True)

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['first_name']

    objects = UserManager()

    class Meta:
        app_label = 'nexus_core'
        unique_together = [('tenant', 'email')]

    def __str__(self):
        return self.email

    @property
    def full_name(self):
        return f"{self.first_name} {self.last_name}".strip()


# ─── TenantSettings ────────────────────────────────────────

class TenantSettings(NexusBaseModel):
    DATA_TYPE_CHOICES = [
        ('STRING', 'String'),
        ('INTEGER', 'Integer'),
        ('BOOLEAN', 'Boolean'),
        ('JSON', 'JSON'),
        ('DECIMAL', 'Decimal'),
    ]

    key = models.CharField(max_length=255)
    value = models.TextField()
    data_type = models.CharField(max_length=20, choices=DATA_TYPE_CHOICES, default='STRING')
    is_sensitive = models.BooleanField(default=False)
    description = models.CharField(max_length=500, blank=True)

    class Meta:
        app_label = 'nexus_core'
        unique_together = ('tenant', 'key')
        verbose_name_plural = 'Tenant Settings'

    def __str__(self):
        return f"{self.key} = {self.value}"

    @classmethod
    def get(cls, tenant, key, default=None):
        """Returns typed value based on data_type."""
        try:
            obj = cls.objects.all_tenants().get(tenant=tenant, key=key)
        except cls.DoesNotExist:
            return default

        return cls._cast_value(obj.value, obj.data_type)

    @classmethod
    def set(cls, tenant, key, value, data_type='STRING'):
        """Upserts a setting."""
        obj, _created = cls.objects.all_tenants().update_or_create(
            tenant=tenant, key=key,
            defaults={'value': str(value), 'data_type': data_type},
        )
        return obj

    @staticmethod
    def _cast_value(value, data_type):
        if data_type == 'INTEGER':
            return int(value)
        elif data_type == 'BOOLEAN':
            return value.lower() in ('true', '1', 'yes')
        elif data_type == 'JSON':
            return json.loads(value)
        elif data_type == 'DECIMAL':
            return Decimal(value)
        return value


# ─── ApiKey ─────────────────────────────────────────────────

class ApiKey(NexusBaseModel):
    name = models.CharField(max_length=255)
    key_prefix = models.CharField(max_length=8)
    key_hash = models.CharField(max_length=128)
    scopes = models.JSONField(default=list)
    rate_limit_rpm = models.IntegerField(default=100)
    is_active = models.BooleanField(default=True)
    last_used_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_core'

    def __str__(self):
        return f"{self.name} ({self.key_prefix}...)"

    @classmethod
    def generate(cls, tenant, name, scopes=None, rate_limit_rpm=100, created_by=None):
        """Create a new API key. Returns (ApiKey instance, raw_key). Raw key shown ONCE."""
        raw_key = f"nxk_{secrets.token_urlsafe(48)}"
        key_hash = hashlib.sha256(raw_key.encode()).hexdigest()
        key_prefix = raw_key[:8]

        api_key = cls(
            tenant=tenant,
            name=name,
            key_prefix=key_prefix,
            key_hash=key_hash,
            scopes=scopes or [],
            rate_limit_rpm=rate_limit_rpm,
            created_by=created_by,
        )
        api_key.save()
        return api_key, raw_key

    @classmethod
    def verify(cls, raw_key):
        """Verify a raw key and return the ApiKey if valid."""
        key_hash = hashlib.sha256(raw_key.encode()).hexdigest()
        try:
            return cls.objects.all_tenants().get(
                key_hash=key_hash, is_active=True, is_deleted=False
            )
        except cls.DoesNotExist:
            return None


# ─── PluginConfig ───────────────────────────────────────────

class PluginConfig(NexusBaseModel):
    PLUGIN_CHOICES = [
        ('WMS', 'Warehouse Management System'),
        ('POS', 'Store Fulfilment & POS'),
        ('WARRANTY', 'Warranty & Expiry Management'),
        ('CUSTOM_PRODUCTS', 'Custom & On-Demand Products'),
        ('B2B_PORTAL', 'B2B Portal'),
        ('ERP_INTEGRATION', 'ERPNext Integration'),
        ('HARDWARE', 'Hardware Peripherals'),
        ('FAST_COMMERCE', 'Fast Commerce'),
    ]

    plugin_name = models.CharField(max_length=100, choices=PLUGIN_CHOICES)
    is_active = models.BooleanField(default=False)
    config_json = models.JSONField(default=dict)
    activated_at = models.DateTimeField(null=True, blank=True)
    activated_by = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='activated_plugins'
    )

    class Meta:
        app_label = 'nexus_core'
        unique_together = ('tenant', 'plugin_name')

    def __str__(self):
        status = 'Active' if self.is_active else 'Inactive'
        return f"{self.plugin_name} ({status})"


# ─── FeatureFlag ────────────────────────────────────────────

class FeatureFlag(NexusBaseModel):
    flag_name = models.CharField(max_length=100)
    is_enabled = models.BooleanField(default=False)
    rollout_percentage = models.IntegerField(default=100)
    description = models.CharField(max_length=500, blank=True)

    class Meta:
        app_label = 'nexus_core'
        unique_together = ('tenant', 'flag_name')

    def __str__(self):
        status = 'ON' if self.is_enabled else 'OFF'
        return f"{self.flag_name} ({status})"

    @classmethod
    def is_active(cls, tenant, flag_name):
        """Returns bool indicating if feature is active for the tenant."""
        try:
            flag = cls.objects.all_tenants().get(tenant=tenant, flag_name=flag_name)
            return flag.is_enabled
        except cls.DoesNotExist:
            return False

    @classmethod
    def require(cls, tenant, flag_name: str) -> bool:
        """
        Returns True if flag is active. Used as a gate in views/tasks:
          if not FeatureFlag.require(tenant, 'ai_enabled'):
              return Response({'error': 'Feature not available on your plan'}, status=403)
        """
        return cls.is_active(tenant, flag_name)


# ─── AuditLog ───────────────────────────────────────────────

class AuditLog(models.Model):
    ACTION_CHOICES = [
        # Original
        ('CREATE', 'Create'),
        ('UPDATE', 'Update'),
        ('DELETE', 'Delete'),
        ('SOFT_DELETE', 'Soft Delete'),
        ('LOGIN', 'Login'),
        ('LOGOUT', 'Logout'),
        ('SETTINGS_CHANGE', 'Settings Change'),
        ('PLUGIN_ACTIVATE', 'Plugin Activate'),
        ('PLUGIN_DEACTIVATE', 'Plugin Deactivate'),
        ('API_KEY_CREATE', 'API Key Create'),
        ('API_KEY_REVOKE', 'API Key Revoke'),
        ('ROLE_CHANGE', 'Role Change'),
        # Phase 3 additions
        ('LOGIN_FAILED', 'Login Failed'),
        ('ACCOUNT_LOCKED', 'Account Locked'),
        ('INVITE_CREATED', 'Invite Created'),
        ('INVITE_ACCEPTED', 'Invite Accepted'),
        ('MFA_ENROLLED', 'MFA Enrolled'),
        ('MFA_DISABLED', 'MFA Disabled'),
        ('PASSWORD_CHANGED', 'Password Changed'),
        ('SESSION_REVOKED', 'Session Revoked'),
        ('PERMISSION_GRANTED', 'Permission Granted'),
        ('PERMISSION_REVOKED', 'Permission Revoked'),
        ('WORKFLOW_RULE_CREATED', 'Workflow Rule Created'),
        ('WORKFLOW_RULE_UPDATED', 'Workflow Rule Updated'),
        ('WORKFLOW_RULE_DELETED', 'Workflow Rule Deleted'),
        ('WEBHOOK_CREATED', 'Webhook Endpoint Created'),
        ('WEBHOOK_DELETED', 'Webhook Endpoint Deleted'),
        ('EXPORT_CREATED', 'Audit Log Export'),
        ('SECURITY_AI_QUERIED', 'Security AI Panel Queried'),
        # PROMPT-02: price override audit trail
        ('PRICE_OVERRIDE', 'Price Override on Order Line'),
    ]

    LOG_TYPE_CHOICES = [
        ('auth', 'Authentication'),
        ('access', 'Access Control'),
        ('data', 'Data Modification'),
        ('system', 'System Event'),
        ('financial', 'Financial'),
        ('security', 'Security Alert'),
        ('inventory', 'Inventory'),
        ('workflow', 'Workflow Automation'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, db_index=True)
    user = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL
    )
    action = models.CharField(max_length=50, choices=ACTION_CHOICES)
    model_name = models.CharField(max_length=100)
    object_id = models.CharField(max_length=36, blank=True)
    before_json = models.JSONField(null=True, blank=True)
    after_json = models.JSONField(null=True, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=500, blank=True)

    # ── Phase 3 additions ──────────────────────────────────────────
    log_type = models.CharField(
        max_length=20,
        choices=LOG_TYPE_CHOICES,
        default='data',
        db_index=True,
    )
    actor_name = models.CharField(
        max_length=255,
        blank=True,
        help_text='Snapshot of user full_name at write time',
    )
    actor_role = models.CharField(
        max_length=50,
        blank=True,
        help_text='Snapshot of user role at write time',
    )
    resource_type = models.CharField(
        max_length=100,
        blank=True,
        help_text='Human-readable entity type, e.g. "Order", "Shipment"',
    )
    resource_label = models.CharField(
        max_length=255,
        blank=True,
        db_index=True,
        help_text='Human-readable identifier, e.g. "NXS-2026-000042"',
    )
    error_message = models.TextField(
        blank=True,
        help_text='Failure reason for error-type events',
    )
    actor_email = models.EmailField(
        blank=True,
        help_text='Email submitted during the auth attempt — populated for LOGIN_FAILED even when the email does not match a real user',
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = 'nexus_core'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'created_at']),
            models.Index(fields=['tenant', 'model_name']),
            models.Index(fields=['tenant', 'log_type', 'created_at']),
            models.Index(fields=['tenant', 'actor_role', 'created_at']),
            models.Index(fields=['tenant', 'resource_type', 'created_at']),
        ]

    def __str__(self):
        return f"{self.action} {self.model_name} ({self.created_at})"

    def save(self, *args, **kwargs):
        if self._state.adding:
            super().save(*args, **kwargs)
        else:
            raise IntegrityError("AuditLog records are immutable and cannot be updated.")

    def delete(self, *args, **kwargs):
        raise IntegrityError("AuditLog records are immutable and cannot be deleted.")


# ──────────────────────────────────────────────────────────────────
# PHASE 1: RBAC, Security Hardening & Tenancy Extension
# ──────────────────────────────────────────────────────────────────


# ─── Permission ──────────────────────────────────────────────────

class Permission(NexusBaseModel):
    """
    DB-driven permission registry. Seeded by management command.
    One row per module × resource × action combination.
    """
    MODULE_CHOICES = [
        ('orders', 'Orders'),
        ('inventory', 'Inventory'),
        ('wms', 'Warehouse Management'),
        ('logistics', 'Logistics'),
        ('returns', 'Returns & QC'),
        ('payments', 'Payments'),
        ('customers', 'Customers'),
        ('vendors', 'Vendors'),
        ('b2b', 'B2B'),
        ('settings', 'Settings'),
        ('users', 'Users'),
        ('reports', 'Reports'),
        ('integrations', 'Integrations'),
        ('promotions', 'Promotions'),
        ('storefront', 'Storefront'),
        ('audit_logs', 'Audit Logs'),
        ('procurement', 'Procurement'),
        ('finance', 'Finance'),
        ('notifications', 'Notifications'),
        ('workflow', 'Workflow'),
        ('zeron', 'AI / Zeron'),
        ('api_keys', 'API Keys'),
        ('plugins', 'Plugins'),
        ('security', 'Security'),
    ]
    ACTION_CHOICES = [
        ('read', 'Read'),
        ('create', 'Create'),
        ('update', 'Update'),
        ('delete', 'Delete'),
        ('approve', 'Approve'),
        ('export', 'Export'),
        ('configure', 'Configure'),
    ]

    module = models.CharField(max_length=50, choices=MODULE_CHOICES)
    resource = models.CharField(max_length=100)      # e.g. 'order', 'sku', 'carrier'
    action = models.CharField(max_length=20, choices=ACTION_CHOICES)
    description = models.CharField(max_length=255, blank=True)
    codename = models.CharField(max_length=100)      # e.g. 'orders.order.read' — auto-computed

    class Meta:
        app_label = 'nexus_core'
        unique_together = ('tenant', 'codename')
        indexes = [
            models.Index(fields=['tenant', 'module']),
        ]

    def save(self, *args, **kwargs):
        self.codename = f'{self.module}.{self.resource}.{self.action}'
        super().save(*args, **kwargs)

    def __str__(self):
        return self.codename


# ─── RolePermission ──────────────────────────────────────────────

class RolePermission(NexusBaseModel):
    """
    Maps a role string to a Permission. Replaces hardcoded permission
    classes with DB-driven grants.
    One row = one role has (or explicitly does not have) one permission.
    """
    role = models.CharField(
        max_length=50,
        choices=User.ROLE_CHOICES,
        db_index=True,
    )
    permission = models.ForeignKey(
        Permission,
        on_delete=models.CASCADE,
        related_name='role_assignments',
    )
    granted = models.BooleanField(default=True)   # False = explicit deny

    class Meta:
        app_label = 'nexus_core'
        unique_together = ('tenant', 'role', 'permission')
        indexes = [
            models.Index(fields=['tenant', 'role']),
        ]

    def __str__(self):
        verb = 'GRANT' if self.granted else 'DENY'
        return f'{self.role} → {verb} → {self.permission.codename}'


# ─── UserSession ─────────────────────────────────────────────────

class UserSession(NexusBaseModel):
    """
    Tracks all active JWT sessions for a user.
    On logout or revocation, is_active is set to False and the JWT is
    blacklisted in Redis. Concurrent session limit enforced at login.
    """
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='sessions',
    )
    access_token_hash = models.CharField(max_length=128, db_index=True)
    refresh_token_hash = models.CharField(max_length=128, db_index=True)
    device_fingerprint = models.CharField(max_length=255, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=500, blank=True)
    is_active = models.BooleanField(default=True, db_index=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    revoked_reason = models.CharField(
        max_length=50,
        blank=True,
        choices=[
            ('LOGOUT', 'Logout'),
            ('PASSWORD_CHANGE', 'Password Change'),
            ('ADMIN_REVOKE', 'Admin Revocation'),
            ('SECURITY_ALERT', 'Security Alert'),
            ('SESSION_LIMIT', 'Concurrent Session Limit'),
        ]
    )
    last_activity_at = models.DateTimeField(auto_now=True)
    expires_at = models.DateTimeField()

    class Meta:
        app_label = 'nexus_core'
        indexes = [
            models.Index(fields=['tenant', 'user', 'is_active']),
            models.Index(fields=['access_token_hash']),
        ]

    def __str__(self):
        return f'Session {str(self.id)[:8]} for {self.user.email} ({"active" if self.is_active else "revoked"})'

    def revoke(self, reason='LOGOUT'):
        """Revoke this session and add token to Redis blacklist."""
        from django.core.cache import cache
        from django.utils import timezone
        self.is_active = False
        self.revoked_at = timezone.now()
        self.revoked_reason = reason
        self.save(update_fields=['is_active', 'revoked_at', 'revoked_reason', 'updated_at'])
        # Blacklist in Redis for remaining token TTL
        cache.set(
            f'token_blacklist:{self.access_token_hash}',
            '1',
            timeout=int((self.expires_at - timezone.now()).total_seconds()) + 60,
        )


# ─── UserInvite ──────────────────────────────────────────────────

class UserInvite(NexusBaseModel):
    """
    Email-based invite system. Token is a URL-safe secret shown ONCE
    in the invite email. Stored as SHA-256 hash.
    """
    email = models.EmailField(db_index=True)
    role = models.CharField(max_length=50, choices=User.ROLE_CHOICES, default='READ_ONLY')
    invited_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='sent_invites',
    )
    token_hash = models.CharField(max_length=128, db_index=True)
    expires_at = models.DateTimeField()           # created_at + 72 hours
    accepted_at = models.DateTimeField(null=True, blank=True)
    accepted_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='accepted_invites',
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        app_label = 'nexus_core'
        indexes = [
            models.Index(fields=['tenant', 'email', 'is_active']),
        ]

    @property
    def is_expired(self):
        from django.utils import timezone
        return timezone.now() > self.expires_at

    def __str__(self):
        status = 'accepted' if self.accepted_at else ('expired' if self.is_expired else 'pending')
        return f'Invite for {self.email} ({status})'


# ─── MFABackupCode ──────────────────────────────────────────────

class MFABackupCode(NexusBaseModel):
    """
    Single-use MFA backup codes. 8 codes generated on MFA enrolment.
    Each code stored as SHA-256 hash. Used codes are soft-deleted.
    """
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='mfa_backup_codes',
    )
    code_hash = models.CharField(max_length=128, db_index=True)
    used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_core'
        indexes = [
            models.Index(fields=['user', 'is_deleted']),
        ]

    def __str__(self):
        return f'Backup code for {self.user.email} ({"used" if self.used_at else "unused"})'


# ─── SecurityAlert ──────────────────────────────────────────────

class SecurityAlert(NexusBaseModel):
    """
    Security incidents detected by the platform. Fed into security dashboard.
    Written by: login failure monitor, anomaly detector, rate limit breaches.
    """
    ALERT_TYPE_CHOICES = [
        ('BRUTE_FORCE', 'Brute Force Login Attempt'),
        ('ACCOUNT_LOCKED', 'Account Locked'),
        ('SUSPICIOUS_IP', 'Suspicious IP Activity'),
        ('CONCURRENT_SESSION_LIMIT', 'Concurrent Session Limit Exceeded'),
        ('MFA_BYPASS_ATTEMPT', 'MFA Bypass Attempt'),
        ('API_KEY_ABUSE', 'API Key Abuse'),
        ('RATE_LIMIT_EXCEEDED', 'Rate Limit Exceeded'),
        ('PRIVILEGE_ESCALATION', 'Privilege Escalation Attempt'),
        ('DATA_EXPORT_ANOMALY', 'Unusual Data Export'),
        ('UNKNOWN', 'Unknown'),
    ]
    SEVERITY_CHOICES = [
        ('LOW', 'Low'),
        ('MEDIUM', 'Medium'),
        ('HIGH', 'High'),
        ('CRITICAL', 'Critical'),
    ]
    STATUS_CHOICES = [
        ('OPEN', 'Open'),
        ('INVESTIGATING', 'Investigating'),
        ('RESOLVED', 'Resolved'),
        ('FALSE_POSITIVE', 'False Positive'),
    ]

    alert_type = models.CharField(max_length=50, choices=ALERT_TYPE_CHOICES, db_index=True)
    severity = models.CharField(max_length=10, choices=SEVERITY_CHOICES, default='MEDIUM')
    source_ip = models.GenericIPAddressField(null=True, blank=True)
    user = models.ForeignKey(
        User, null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name='security_alerts',
    )
    details = models.JSONField(default=dict)     # flexible metadata per alert type
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='OPEN')
    resolved_by = models.ForeignKey(
        User, null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name='resolved_alerts',
    )
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_core'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'status', 'severity']),
            models.Index(fields=['tenant', 'alert_type', 'created_at']),
        ]

    def __str__(self):
        return f'{self.alert_type} [{self.severity}] — {self.status}'


# ─── SubscriptionPlan ───────────────────────────────────────────

class SubscriptionPlan(NexusBaseModel):
    """
    Platform-level plan definition. Not tenant-scoped to data, but each
    tenant references a plan. Stored in the public schema.
    """
    PLAN_CHOICES = [
        ('STARTER', 'Starter'),
        ('GROWTH', 'Growth'),
        ('BUSINESS', 'Business'),
        ('ENTERPRISE', 'Enterprise'),
    ]

    plan_code = models.CharField(max_length=50, choices=PLAN_CHOICES, unique=True)
    display_name = models.CharField(max_length=100)
    max_users = models.IntegerField(default=5)
    max_skus = models.IntegerField(default=500)
    max_orders_per_month = models.IntegerField(default=1000)
    features = models.JSONField(default=dict)    # feature_flag_name → bool
    is_active = models.BooleanField(default=True)

    class Meta:
        app_label = 'nexus_core'

    def __str__(self):
        return f'{self.display_name} ({self.plan_code})'


# ──────────────────────────────────────────────────────────────────
# PHASE 2: Workflow Automation Engine
# ──────────────────────────────────────────────────────────────────


# ─── WorkflowRule ───────────────────────────────────────────────

class WorkflowRule(NexusBaseModel):
    """
    Defines a single trigger-condition-action automation rule.
    The engine evaluates all active rules for a tenant against every
    platform event published to the event bus.
    """

    TRIGGER_EVENT_CHOICES = [
        ('order.created', 'Order Created'),
        ('order.confirmed', 'Order Confirmed'),
        ('order.packed', 'Order Packed'),
        ('order.shipped', 'Order Shipped'),
        ('order.delivered', 'Order Delivered'),
        ('order.cancelled', 'Order Cancelled'),
        ('order.on_hold', 'Order Put On Hold'),
        ('order.sla_breach_warning', 'Order SLA Breach Warning (T-30min)'),
        ('order.sla_breached', 'Order SLA Breached'),
        ('inventory.low_stock', 'Inventory Low Stock'),
        ('inventory.out_of_stock', 'Inventory Out of Stock'),
        ('inventory.reorder_triggered', 'Inventory Reorder Triggered'),
        ('shipment.ndr_received', 'Shipment NDR Received'),
        ('shipment.rto_initiated', 'Shipment RTO Initiated'),
        ('payment.captured', 'Payment Captured'),
        ('payment.failed', 'Payment Failed'),
        ('payment.refund_processed', 'Refund Processed'),

        # ============ NEW (10) ============
        ('flow.status_entered',           'Custom Flow: Status Entered'),
        ('flow.status_exited',            'Custom Flow: Status Exited'),
        ('return.requested',              'Return Requested'),
        ('return.approved',               'Return Approved'),
        ('return.qc_completed',           'Return QC Completed'),
        ('customer.tier_changed',         'Customer Loyalty Tier Changed'),
        ('b2b.credit_limit_approaching',  'B2B Credit Limit Approaching'),
        ('b2b.payment_overdue',           'B2B Payment Overdue'),
        ('vendor.po_overdue',             'Purchase Order Overdue'),
        ('campaign.engagement_threshold', 'Campaign Engagement Threshold Hit'),
    ]

    CONDITION_LOGIC_CHOICES = [
        ('AND', 'All conditions must be true'),
        ('OR', 'Any condition must be true'),
    ]

    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    trigger_event = models.CharField(
        max_length=60,
        choices=TRIGGER_EVENT_CHOICES,
        db_index=True,
    )
    conditions = models.JSONField(
        default=list,
        help_text='List of {field, operator, value} objects',
    )
    condition_logic = models.CharField(
        max_length=3,
        choices=CONDITION_LOGIC_CHOICES,
        default='AND',
    )
    actions = models.JSONField(
        default=list,
        help_text='List of {type, params} objects in execution order',
    )
    is_active = models.BooleanField(default=True, db_index=True)
    priority = models.IntegerField(
        default=100,
        help_text='Lower number = higher priority. Rules execute in ascending priority order.',
    )
    execution_count = models.BigIntegerField(default=0)
    last_triggered_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_core'
        ordering = ['priority', 'created_at']
        indexes = [
            models.Index(fields=['tenant', 'trigger_event', 'is_active']),
            models.Index(fields=['tenant', 'priority']),
        ]

    def __str__(self):
        status = 'active' if self.is_active else 'inactive'
        return f'[{self.trigger_event}] {self.name} (priority={self.priority}, {status})'


# ─── WorkflowRuleVersion ────────────────────────────────────────

class WorkflowRuleVersion(NexusBaseModel):
    """
    Immutable snapshot of a WorkflowRule at each save.
    Created automatically by a post_save signal on WorkflowRule.
    Enables rule change audit trail and rollback.
    """
    rule = models.ForeignKey(
        WorkflowRule,
        on_delete=models.CASCADE,
        related_name='versions',
    )
    version_number = models.PositiveIntegerField()
    rule_snapshot = models.JSONField(
        help_text='Full serialisation of the WorkflowRule at this version',
    )
    change_summary = models.CharField(max_length=500, blank=True)

    class Meta:
        app_label = 'nexus_core'
        unique_together = ('tenant', 'rule', 'version_number')
        ordering = ['-version_number']

    def __str__(self):
        return f'{self.rule.name} v{self.version_number}'


# ─── WorkflowExecution ──────────────────────────────────────────

class WorkflowExecution(NexusBaseModel):
    """
    Immutable log of every WorkflowRule evaluation attempt.
    One row per (rule × event). Created by the EventBusConsumer task.
    Never updated after creation — append-only enforced by overriding save().
    """
    rule = models.ForeignKey(
        WorkflowRule,
        on_delete=models.SET_NULL,
        null=True,
        related_name='executions',
    )
    trigger_event = models.CharField(max_length=60, db_index=True)
    entity_type = models.CharField(
        max_length=50,
        help_text='e.g. Order, Shipment, PlatformInventory',
    )
    entity_id = models.CharField(max_length=36, db_index=True)
    conditions_passed = models.BooleanField()
    actions_executed = models.JSONField(
        default=list,
        help_text='List of {type, status, result, error} per executed action',
    )
    total_duration_ms = models.IntegerField(default=0)
    had_failures = models.BooleanField(default=False)
    event_payload_snapshot = models.JSONField(
        default=dict,
        help_text='Snapshot of the event payload at execution time',
    )
    skip_reason = models.CharField(
        max_length=255,
        blank=True,
        help_text='Why conditions were skipped (e.g. rule inactive, no conditions match)',
    )

    class Meta:
        app_label = 'nexus_core'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'trigger_event', 'created_at']),
            models.Index(fields=['tenant', 'rule', 'created_at']),
            models.Index(fields=['tenant', 'entity_type', 'entity_id']),
        ]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise IntegrityError('WorkflowExecution records are immutable.')
        super().save(*args, **kwargs)

    def __str__(self):
        rule_name = self.rule.name if self.rule else 'deleted rule'
        result = 'PASSED' if self.conditions_passed else 'SKIPPED'
        return f'[{result}] {rule_name} → {self.trigger_event} on {self.entity_type}:{self.entity_id}'


# ─── WebhookEndpoint ────────────────────────────────────────────

class WebhookEndpoint(NexusBaseModel):
    """
    Outbound webhook destination configured by tenants.
    The platform sends POST requests to this URL when subscribed events fire.
    Secret is stored as SHA-256 hash — used to sign payloads (HMAC-SHA256).
    Auto-disabled after 10 consecutive failures.
    """
    name = models.CharField(max_length=255)
    url = models.URLField(
        max_length=1000,
        help_text='Must be HTTPS in production',
    )
    secret_hash = models.CharField(
        max_length=128,
        blank=True,
        help_text='SHA-256 of the webhook signing secret',
    )
    subscribed_events = models.JSONField(
        default=list,
        help_text='List of event strings from WorkflowRule.TRIGGER_EVENT_CHOICES',
    )
    is_active = models.BooleanField(default=True)
    consecutive_failure_count = models.IntegerField(default=0)
    last_success_at = models.DateTimeField(null=True, blank=True)
    last_failure_at = models.DateTimeField(null=True, blank=True)
    last_failure_reason = models.TextField(blank=True)

    class Meta:
        app_label = 'nexus_core'
        indexes = [
            models.Index(fields=['tenant', 'is_active']),
        ]

    def __str__(self):
        status = 'active' if self.is_active else 'disabled'
        return f'{self.name} → {self.url} ({status})'

    def record_success(self):
        self.consecutive_failure_count = 0
        self.last_success_at = timezone.now()
        self.save(update_fields=[
            'consecutive_failure_count', 'last_success_at', 'updated_at',
        ])

    def record_failure(self, reason: str):
        self.consecutive_failure_count += 1
        self.last_failure_at = timezone.now()
        self.last_failure_reason = reason[:500]
        if self.consecutive_failure_count >= 10:
            self.is_active = False
        self.save(update_fields=[
            'consecutive_failure_count', 'last_failure_at',
            'last_failure_reason', 'is_active', 'updated_at',
        ])


# ──────────────────────────────────────────────────────────────────
# PHASE 19: API Platform & Developer Portal
# ──────────────────────────────────────────────────────────────────


class ApiUsageLog(models.Model):
    """
    Append-only log of every API key request.
    Retained 90 days. Used for usage analytics in developer portal.
    NOT a NexusBaseModel — no soft-delete, no created_by FK.
    """
    tenant      = models.ForeignKey(Tenant, on_delete=models.CASCADE, db_index=True)
    api_key     = models.ForeignKey(ApiKey, on_delete=models.SET_NULL, null=True, db_index=True)
    endpoint    = models.CharField(max_length=255)
    method      = models.CharField(max_length=10)
    status_code = models.IntegerField()
    response_ms = models.IntegerField(default=0)
    ip_address  = models.GenericIPAddressField(null=True, blank=True)
    created_at  = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        app_label    = 'nexus_core'
        ordering     = ['-created_at']
        indexes      = [
            models.Index(fields=['tenant', 'api_key', 'created_at']),
            models.Index(fields=['tenant', 'created_at']),
        ]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise IntegrityError('ApiUsageLog is immutable.')
        super().save(*args, **kwargs)


# ─── WebhookDeliveryLog ─────────────────────────────────────────

class WebhookDeliveryLog(NexusBaseModel):
    """
    Per-attempt delivery log for outbound webhooks.
    One row per HTTP attempt (including retries).
    Retained for 30 days.
    """
    endpoint = models.ForeignKey(
        WebhookEndpoint,
        on_delete=models.CASCADE,
        related_name='delivery_logs',
    )
    event_type = models.CharField(max_length=60)
    payload_hash = models.CharField(max_length=64)     # SHA-256 of payload
    attempt_number = models.IntegerField(default=1)
    http_status_code = models.IntegerField(null=True, blank=True)
    response_body = models.TextField(blank=True)
    latency_ms = models.IntegerField(default=0)
    success = models.BooleanField(default=False)
    error_message = models.TextField(blank=True)

    class Meta:
        app_label = 'nexus_core'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'endpoint', 'created_at']),
            models.Index(fields=['tenant', 'event_type', 'success']),
        ]

    def __str__(self):
        result = 'OK' if self.success else f'FAIL({self.http_status_code})'
        return f'{self.endpoint.name} [{result}] attempt {self.attempt_number}'


# ─── InvoiceCounter ─────────────────────────────────────────────

class InvoiceCounter(models.Model):
    """
    Atomic invoice sequence counter per tenant per year/month.
    Replaces the Redis-only inv_seq cache key in nexus_finance.tasks.
    Uses SELECT FOR UPDATE for true atomicity under concurrent invoice generation.

    This is NOT a NexusBaseModel — it's a plain model with its own tenant FK.
    The counter must survive soft-delete cycles.
    """
    tenant = models.ForeignKey(
        Tenant,
        on_delete=models.CASCADE,
        db_index=True,
    )
    year = models.IntegerField()
    month = models.IntegerField()
    last_sequence = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_core'
        unique_together = ('tenant', 'year', 'month')

    @classmethod
    def next_number(cls, tenant, year: int, month: int) -> int:
        """
        Atomically increment and return the next sequence number.
        Uses SELECT FOR UPDATE to prevent race conditions.
        Must be called inside a transaction.atomic() block.
        Returns an integer e.g. 1, 2, 3...
        """
        from django.db import transaction
        with transaction.atomic():
            counter, _ = cls.objects.select_for_update().get_or_create(
                tenant=tenant,
                year=year,
                month=month,
                defaults={'last_sequence': 0},
            )
            counter.last_sequence += 1
            counter.save(update_fields=['last_sequence'])
            return counter.last_sequence

    def __str__(self):
        return f'Invoice counter {self.tenant.name} {self.year}/{self.month:02d}: {self.last_sequence}'


# ──────────────────────────────────────────────────────────────────
# FLOW BUILDER: FlowDefinition, FlowStatus, FlowTransition, FlowAssignment
# ──────────────────────────────────────────────────────────────────


class FlowDefinition(NexusBaseModel):
    """
    Tenant-defined order lifecycle. A named set of statuses and transitions
    that replaces or extends the system default 16-status flow.
    """
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    is_default = models.BooleanField(default=False)
    canvas_json = models.JSONField(
        default=dict,
        help_text='Visual layout: {nodes: [{id, x, y}], edges: [{from, to}]}'
    )
    version = models.IntegerField(default=1)
    published_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_core'
        unique_together = ('tenant', 'name')
        indexes = [
            models.Index(fields=['tenant', 'is_active']),
        ]

    def __str__(self):
        return f"{self.name} (v{self.version})"

    def save(self, *args, **kwargs):
        # Only one flow can be default per tenant — enforce it
        if self.is_default:
            FlowDefinition.objects.filter(
                tenant=self.tenant, is_default=True
            ).exclude(pk=self.pk).update(is_default=False)
        super().save(*args, **kwargs)


class FlowStatus(NexusBaseModel):
    """
    A single status node in a FlowDefinition.
    Represents a state in the order state machine.
    """
    STATUS_TYPE_CHOICES = [
        ('INITIAL',          'Initial State (order starts here)'),
        ('ACTIVE',           'Active State (processing)'),
        ('WAITING',          'Waiting for Input (customer/external)'),
        ('TERMINAL_SUCCESS', 'Terminal - Completed Successfully'),
        ('TERMINAL_FAIL',    'Terminal - Cancelled/Failed'),
    ]

    TAX_TRIGGER_CHOICES = [
        ('',            'None'),
        ('ON_ENTER',    'Calculate tax when entering this status'),
        ('ON_INVOICE',  'Generate GST invoice on entering'),
        ('ON_DELIVER',  'Finalize tax on delivery'),
        ('CUSTOM',      'Custom via webhook'),
    ]

    SHIPPING_TYPE_CHOICES = [
        ('',              'Any'),
        ('STANDARD',      'Standard courier'),
        ('EXPRESS',       'Express (same-day)'),
        ('COLD_CHAIN',    'Cold chain (refrigerated)'),
        ('OVERSIZED',     'Oversized freight'),
        ('DIGITAL',       'Digital delivery only'),
        ('INSTALLATION',  'Delivery + installation'),
        ('HYPERLOCAL',    'Hyperlocal <2hr'),
    ]

    flow = models.ForeignKey(
        FlowDefinition, on_delete=models.CASCADE,
        related_name='statuses'
    )
    code = models.CharField(max_length=50)       # e.g. 'DESIGN_APPROVAL'
    label = models.CharField(max_length=100)     # e.g. 'Design Approval Pending'
    description = models.TextField(blank=True)
    status_type = models.CharField(
        max_length=20, choices=STATUS_TYPE_CHOICES, default='ACTIVE'
    )
    color = models.CharField(max_length=7, default='#6b7280')

    # SLA configuration
    sla_hours = models.IntegerField(null=True, blank=True)
    sla_warning_hours = models.IntegerField(null=True, blank=True)

    # Behavior
    tax_trigger = models.CharField(
        max_length=20, choices=TAX_TRIGGER_CHOICES, blank=True
    )
    shipping_type_constraint = models.CharField(
        max_length=20, choices=SHIPPING_TYPE_CHOICES, blank=True
    )

    # Notifications on entering this status
    auto_notify_on_enter = models.BooleanField(default=False)
    notification_template_code = models.CharField(max_length=100, blank=True)

    # Canvas position (for the visual builder)
    position_x = models.IntegerField(default=0)
    position_y = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_core'
        unique_together = ('flow', 'code')
        ordering = ['position_y', 'position_x']

    def __str__(self):
        return f"{self.code} — {self.label}"


class FlowTransition(NexusBaseModel):
    """
    A valid transition edge between two FlowStatuses.
    Represents a directed edge in the state machine graph.
    """
    flow = models.ForeignKey(
        FlowDefinition, on_delete=models.CASCADE,
        related_name='transitions'
    )
    from_status = models.ForeignKey(
        FlowStatus, on_delete=models.CASCADE,
        related_name='outgoing_transitions'
    )
    to_status = models.ForeignKey(
        FlowStatus, on_delete=models.CASCADE,
        related_name='incoming_transitions'
    )

    label = models.CharField(max_length=100)  # Button label in UI
    role_required = models.CharField(
        max_length=50, blank=True,
        help_text='Role required to trigger. Blank = any authenticated user.'
    )
    requires_note = models.BooleanField(default=False)
    requires_reason = models.BooleanField(default=False)
    reason_choices = models.JSONField(
        default=list,
        help_text='List of strings shown as reason dropdown'
    )

    # Publish event on transition (for workflow automation)
    trigger_workflow_event = models.CharField(
        max_length=60, blank=True,
        help_text='Event string published to EventBus on this transition'
    )

    class Meta:
        app_label = 'nexus_core'
        unique_together = ('flow', 'from_status', 'to_status')

    def __str__(self):
        return f"{self.from_status.code} → {self.to_status.code} ({self.label})"


class FlowAssignment(NexusBaseModel):
    """
    Assigns a FlowDefinition to a scope.
    When an order is created, FlowResolver uses these to determine which flow applies.

    Resolution order (highest priority first):
      1. PRODUCT-specific assignment
      2. CATEGORY assignment
      3. CHANNEL assignment
      4. DEFAULT (applies to all unmatched orders)

    Within each scope, `priority` (lower wins) breaks ties.
    """
    SCOPE_CHOICES = [
        ('PRODUCT',  'Specific Product'),
        ('CATEGORY', 'Product Category'),
        ('CHANNEL',  'Order Channel'),
        ('DEFAULT',  'Default (all orders)'),
    ]

    flow = models.ForeignKey(
        FlowDefinition, on_delete=models.CASCADE,
        related_name='assignments'
    )
    scope = models.CharField(max_length=15, choices=SCOPE_CHOICES)

    # Scope-specific fields (only one is populated based on scope)
    product_id = models.UUIDField(null=True, blank=True)
    category_id = models.UUIDField(null=True, blank=True)
    channel = models.CharField(max_length=30, blank=True)

    priority = models.IntegerField(default=100)

    class Meta:
        app_label = 'nexus_core'
        ordering = ['priority']
        indexes = [
            models.Index(fields=['tenant', 'scope', 'priority']),
            models.Index(fields=['tenant', 'channel']),
        ]

    def __str__(self):
        scope_key = {
            'PRODUCT': str(self.product_id),
            'CATEGORY': str(self.category_id),
            'CHANNEL': self.channel,
            'DEFAULT': '*',
        }.get(self.scope, '?')
        return f"{self.flow.name} → {self.scope}:{scope_key}"


# ──────────────────────────────────────────────────────────────────
# CustomTriggerDefinition
# ──────────────────────────────────────────────────────────────────


class CustomTriggerDefinition(NexusBaseModel):
    """
    Tenant-defined trigger event types for workflow automation.
    Allows businesses to define custom events beyond the 17 built-in ones.

    Events are published via POST /api/custom-triggers/publish/
    """
    event_code = models.CharField(
        max_length=100,
        help_text='Event identifier (e.g. customer.milestone.10th_order)'
    )
    label = models.CharField(max_length=255)
    description = models.TextField(blank=True)

    # JSON Schema describing expected payload
    payload_schema = models.JSONField(
        default=dict,
        help_text='JSON Schema for payload validation and UI field picker'
    )

    # Whether rules can be triggered by this event
    is_active = models.BooleanField(default=True)

    # Usage tracking
    total_published = models.BigIntegerField(default=0)
    last_published_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_core'
        unique_together = ('tenant', 'event_code')

    def __str__(self):
        return f"{self.event_code} ({self.label})"


# ──────────────────────────────────────────────────────────────────
# DashboardLayout
# ──────────────────────────────────────────────────────────────────


class DashboardLayout(NexusBaseModel):
    """
    Per-user custom dashboard configuration.
    Stores widget positions and configurations using react-grid-layout format.
    """
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='dashboard_layout'
    )
    widgets_json = models.JSONField(
        default=list,
        help_text=(
            'Array of widget config objects: '
            '[{"id": "kpi-revenue", "type": "kpi"|"table"|"chart"|"alerts"|"ai", '
            '"title": "Today Revenue", "reportTemplateId": "uuid"|null, '
            '"metric": "grand_total_paise", "aggregation": "sum"|"count"|"avg", '
            '"chartType": "bar"|"line"|"donut"|null, "filters": {"date_range": "today"}, '
            '"position": {"x": 0, "y": 0, "w": 3, "h": 2}}]'
        )
    )

    class Meta:
        app_label = 'nexus_core'


# ──────────────────────────────────────────────────────────────────
# AICallLog — every AI inference call logged for cost, audit, training
# (renamed from AIDecisionLog to avoid confusion with nexus_zeron.AIDecisionLog
#  which tracks human decisions on AI suggestions)
# ──────────────────────────────────────────────────────────────────


class AICallLog(NexusBaseModel):
    """
    One row per AI inference call. Enables:
      - Cost tracking per tenant per feature
      - Accuracy measurement via human_override flag
      - Audit trail for compliance
      - Training data collection for fine-tuning
    Distinct from nexus_zeron.AIDecisionLog which tracks human accept/override outcomes.
    """
    tenant = models.ForeignKey(
        'nexus_core.Tenant',
        on_delete=models.CASCADE,
        db_index=True,
        related_name='ai_call_logs',
    )
    feature = models.CharField(
        max_length=50,
        db_index=True,
        help_text="e.g. 'hsn_classify', 'fraud_score', 'ndr_triage'",
    )
    model = models.CharField(
        max_length=64,
        help_text="e.g. 'gemini-flash', 'claude-haiku-4-5', 'ollama:qwen2.5:7b'",
    )
    input = models.JSONField(default=dict, help_text='Redacted input payload')
    output = models.JSONField(default=dict, help_text='Model output')
    confidence = models.DecimalField(max_digits=4, decimal_places=3, null=True, blank=True)
    latency_ms = models.IntegerField(null=True, blank=True)
    cost_paise = models.IntegerField(default=0)
    cache_hit = models.BooleanField(default=False)
    human_override = models.BooleanField(default=False, db_index=True)
    human_override_value = models.JSONField(default=dict, blank=True)
    override_reason = models.CharField(max_length=255, blank=True)
    called_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        app_label = 'nexus_core'
        indexes = [
            models.Index(fields=['tenant', 'feature', '-called_at']),
            models.Index(fields=['tenant', 'human_override']),
        ]

    def __str__(self):
        return f'{self.feature}@{self.model} conf={self.confidence}'


# Backwards-compat alias so existing imports don't break during the rename rollout
AIDecisionLog = AICallLog


# ──────────────────────────────────────────────────────────────────
# ConsentRecord — immutable consent ledger for DPDPA/GDPR
# ──────────────────────────────────────────────────────────────────


class ConsentRecord(NexusBaseModel):
    """
    Append-only ledger of consent grants and revocations.

    Every user interaction that modifies consent state (accept cookies,
    tick "receive marketing emails", revoke WhatsApp transactional,
    execute a DSAR erasure) writes a row. The latest row per
    (tenant, subject_type, subject_id, purpose) is the current state.

    Never update or delete — amending consent means writing a new row.
    """
    ACTION_CHOICES = [
        ('GRANTED', 'Granted'),
        ('REVOKED', 'Revoked'),
    ]

    subject_type = models.CharField(
        max_length=30,
        help_text="'customer' | 'user' | 'vendor' | 'anonymous'",
        db_index=True,
    )
    subject_id = models.CharField(
        max_length=128,
        help_text='UUID or hashed phone/email for the consenting entity',
        db_index=True,
    )
    purpose = models.CharField(
        max_length=50,
        help_text="e.g. 'marketing' | 'analytics' | 'whatsapp_transactional' | 'data_erasure'",
        db_index=True,
    )
    action = models.CharField(max_length=10, choices=ACTION_CHOICES)
    ip = models.CharField(max_length=64, blank=True)
    user_agent = models.CharField(max_length=500, blank=True)
    version = models.CharField(max_length=40, blank=True, help_text='ToS/privacy-policy version')
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        app_label = 'nexus_core'
        indexes = [
            models.Index(fields=['tenant', 'subject_type', 'subject_id', 'purpose', '-created_at']),
        ]

    def save(self, *args, **kwargs):
        # Append-only: disallow updates once the row exists
        if self.pk and ConsentRecord.objects.filter(pk=self.pk).exists():
            raise IntegrityError(
                'ConsentRecord is append-only; write a new row instead of updating.'
            )
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise IntegrityError('ConsentRecord rows cannot be deleted (append-only ledger).')

    def soft_delete(self, user=None):
        raise IntegrityError('ConsentRecord rows cannot be soft-deleted.')

    def __str__(self):
        return f'{self.subject_type}:{self.subject_id} {self.purpose} → {self.action}'


# ──────────────────────────────────────────────────────────────────
# ToSAcceptance — click-through tracking for legal acceptance
# ──────────────────────────────────────────────────────────────────


class ToSAcceptance(NexusBaseModel):
    """
    One row per (user, document_type, version). When a tenant's ToS or
    privacy policy version is bumped, middleware forces users to re-accept
    before any non-GET request succeeds.
    """
    DOC_CHOICES = [
        ('TOS', 'Terms of Service'),
        ('PRIVACY', 'Privacy Policy'),
        ('DPA', 'Data Processing Agreement'),
        ('COOKIE', 'Cookie Policy'),
    ]

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='tos_acceptances',
    )
    document_type = models.CharField(max_length=20, choices=DOC_CHOICES, db_index=True)
    version = models.CharField(max_length=40, db_index=True)
    ip = models.CharField(max_length=64, blank=True)
    user_agent = models.CharField(max_length=500, blank=True)

    class Meta:
        app_label = 'nexus_core'
        unique_together = ('tenant', 'user', 'document_type', 'version')
        indexes = [
            models.Index(fields=['tenant', 'user', 'document_type', '-created_at']),
        ]

    def save(self, *args, **kwargs):
        if self.pk and ToSAcceptance.objects.filter(pk=self.pk).exists():
            raise IntegrityError('ToSAcceptance rows are append-only.')
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise IntegrityError('ToSAcceptance rows cannot be deleted.')

    def __str__(self):
        return f'{self.user} accepted {self.document_type} v{self.version}'


# ──────────────────────────────────────────────────────────────────
# Pincode — platform-wide reference data for Indian pincodes.
# Shared across tenants, so it is a plain Model (NOT NexusBaseModel).
# Used by the Tax Engine v2 to resolve seller/buyer state when only
# the pincode is available on an address.
# ──────────────────────────────────────────────────────────────────


class Pincode(models.Model):
    """
    Indian pincode → state mapping. Platform-global reference data
    (no tenant scoping). Populated via `manage.py seed_pincodes` and
    consumed by `nexus_core.services.pincode_resolver`.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    pincode = models.CharField(max_length=6, unique=True, db_index=True)
    state_code = models.CharField(
        max_length=2,
        db_index=True,
        help_text="ISO 3166-2:IN subdivision code without the 'IN-' prefix (e.g. 'KA', 'MH', 'DL')",
    )
    district = models.CharField(max_length=80, blank=True)
    region = models.CharField(max_length=80, blank=True)
    is_active = models.BooleanField(default=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        app_label = 'nexus_core'
        indexes = [
            models.Index(fields=['state_code', 'is_active']),
        ]

    def __str__(self):
        return f'{self.pincode} → {self.state_code}'
