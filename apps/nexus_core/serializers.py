from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import (
    ApiKey,
    AuditLog,
    FeatureFlag,
    MFABackupCode,
    Permission,
    PluginConfig,
    RolePermission,
    SecurityAlert,
    Tenant,
    TenantSettings,
    User,
    UserInvite,
    UserSession,
)


class NexusTokenObtainPairSerializer(TokenObtainPairSerializer):
    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token['tenant_id'] = str(user.tenant_id) if user.tenant_id else None
        token['tenant_schema'] = user.tenant.schema_name if user.tenant else None
        token['role'] = user.role
        token['email'] = user.email
        token['full_name'] = f"{user.first_name} {user.last_name}".strip()
        token['is_staff'] = user.is_staff
        return token


class TenantSerializer(serializers.ModelSerializer):
    class Meta:
        model = Tenant
        fields = [
            'id', 'name', 'schema_name', 'plan', 'region', 'is_active',
            'created_at', 'onboarded_at', 'timezone', 'currency',
        ]
        read_only_fields = fields


class UserSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=False)
    tenant_info = TenantSerializer(source='tenant', read_only=True)

    class Meta:
        model = User
        fields = [
            'id', 'tenant', 'tenant_info', 'email', 'phone', 'first_name',
            'last_name', 'role', 'is_active', 'is_staff', 'is_settings_admin',
            'created_at', 'updated_at', 'last_login_at', 'password',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at', 'last_login_at']

    def create(self, validated_data):
        password = validated_data.pop('password', None)
        user = User(**validated_data)
        if password:
            user.set_password(password)
        user.save()
        return user

    def update(self, instance, validated_data):
        password = validated_data.pop('password', None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        if password:
            instance.set_password(password)
        instance.save()
        return instance


class TenantSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = TenantSettings
        fields = [
            'id', 'tenant', 'key', 'value', 'data_type', 'is_sensitive',
            'description', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if instance.is_sensitive:
            data['value'] = '********'
        return data


class ApiKeySerializer(serializers.ModelSerializer):
    class Meta:
        model = ApiKey
        fields = [
            'id', 'tenant', 'name', 'key_prefix', 'scopes',
            'rate_limit_rpm', 'is_active', 'last_used_at', 'expires_at',
            'created_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'key_prefix', 'is_active',
            'last_used_at', 'created_at',
        ]


class ApiKeyCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=255)
    scopes = serializers.ListField(child=serializers.CharField(), required=False, default=list)
    rate_limit_rpm = serializers.IntegerField(default=100)


class PluginConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = PluginConfig
        fields = [
            'id', 'tenant', 'plugin_name', 'is_active', 'config_json',
            'activated_at', 'activated_by', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'plugin_name', 'activated_at',
            'activated_by', 'created_at', 'updated_at',
        ]


class FeatureFlagSerializer(serializers.ModelSerializer):
    class Meta:
        model = FeatureFlag
        fields = [
            'id', 'tenant', 'flag_name', 'is_enabled', 'rollout_percentage',
            'description', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class AuditLogSerializer(serializers.ModelSerializer):
    user_email = serializers.EmailField(source='user.email', read_only=True, default=None)

    class Meta:
        model = AuditLog
        fields = [
            'id', 'tenant', 'user', 'user_email', 'action', 'model_name',
            'object_id', 'before_json', 'after_json', 'ip_address',
            'user_agent', 'created_at',
        ]
        read_only_fields = fields


# ────────────────────────────────────────────────────────────────
# PHASE 1: RBAC & Security Serializers
# ────────────────────────────────────────────────────────────────

class UserSessionSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserSession
        fields = [
            'id', 'user', 'ip_address', 'user_agent', 'device_fingerprint',
            'is_active', 'last_activity_at', 'expires_at', 'created_at',
        ]
        read_only_fields = fields


class UserInviteSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserInvite
        fields = [
            'id', 'tenant', 'email', 'role', 'invited_by', 'expires_at',
            'accepted_at', 'is_active', 'created_at',
        ]
        read_only_fields = ['id', 'tenant', 'invited_by', 'accepted_at', 'created_at']


class PermissionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Permission
        fields = ['id', 'module', 'resource', 'action', 'codename', 'description']
        read_only_fields = ['id', 'codename']


class RolePermissionSerializer(serializers.ModelSerializer):
    permission_codename = serializers.CharField(source='permission.codename', read_only=True)

    class Meta:
        model = RolePermission
        fields = ['id', 'role', 'permission', 'permission_codename', 'granted', 'created_at']
        read_only_fields = ['id', 'permission_codename', 'created_at']


class SecurityAlertSerializer(serializers.ModelSerializer):
    user_email = serializers.EmailField(source='user.email', read_only=True, default=None)

    class Meta:
        model = SecurityAlert
        fields = [
            'id', 'tenant', 'alert_type', 'severity', 'source_ip', 'user',
            'user_email', 'details', 'status', 'resolved_by', 'resolved_at', 'created_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'alert_type', 'severity', 'source_ip', 'user',
            'user_email', 'details', 'created_at',
        ]
