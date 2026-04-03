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
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    is_settings_admin = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    last_login_at = models.DateTimeField(null=True, blank=True)

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['first_name']

    objects = UserManager()

    class Meta:
        app_label = 'nexus_core'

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


# ─── AuditLog ───────────────────────────────────────────────

class AuditLog(models.Model):
    ACTION_CHOICES = [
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
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = 'nexus_core'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'created_at']),
            models.Index(fields=['tenant', 'model_name']),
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
