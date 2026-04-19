from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import (
    ApiKey,
    AuditLog,
    CustomTriggerDefinition,
    DashboardLayout,
    FeatureFlag,
    FlowAssignment,
    FlowDefinition,
    FlowStatus,
    FlowTransition,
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
    WebhookDeliveryLog,
    WebhookEndpoint,
    WorkflowExecution,
    WorkflowRule,
    WorkflowRuleVersion,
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
        token['vendor_id'] = str(user.vendor_id) if user.vendor_id else None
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
            'id', 'tenant', 'user', 'user_email',
            'action', 'log_type',
            'model_name', 'resource_type', 'resource_label',
            'object_id',
            'actor_name', 'actor_role', 'actor_email',
            'before_json', 'after_json',
            'ip_address', 'user_agent', 'error_message',
            'created_at',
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


# ─────────────────────────────────────────────────────────────────
# PHASE 2: Workflow Automation Serializers
# ─────────────────────────────────────────────────────────────────


class WorkflowRuleSerializer(serializers.ModelSerializer):
    """Serializer for WorkflowRule with validation."""
    execution_count = serializers.IntegerField(read_only=True)
    last_triggered_at = serializers.DateTimeField(read_only=True)
    version_count = serializers.SerializerMethodField()

    class Meta:
        model = WorkflowRule
        fields = [
            'id', 'tenant', 'name', 'description', 'trigger_event',
            'conditions', 'condition_logic', 'actions', 'is_active',
            'priority', 'execution_count', 'last_triggered_at',
            'version_count', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'execution_count', 'last_triggered_at',
            'version_count', 'created_at', 'updated_at',
        ]

    def get_version_count(self, obj):
        return obj.versions.count()

    def validate_conditions(self, value):
        """Validate each condition has field, operator, and value."""
        if not isinstance(value, list):
            raise serializers.ValidationError('conditions must be a list')
        VALID_OPERATORS = {
            'equals', 'not_equals', 'greater_than', 'less_than',
            'greater_than_or_equal', 'less_than_or_equal',
            'contains', 'in_list', 'not_in_list', 'is_null', 'not_null',
        }
        for i, condition in enumerate(value):
            if not isinstance(condition, dict):
                raise serializers.ValidationError(f'condition[{i}] must be a dict')
            if 'field' not in condition:
                raise serializers.ValidationError(f'condition[{i}] missing field')
            if 'operator' not in condition:
                raise serializers.ValidationError(f'condition[{i}] missing operator')
            if condition['operator'] not in VALID_OPERATORS:
                raise serializers.ValidationError(
                    f'condition[{i}].operator must be one of {VALID_OPERATORS}'
                )
        return value

    def validate_actions(self, value):
        """Validate each action has a type."""
        if not isinstance(value, list):
            raise serializers.ValidationError('actions must be a list')
        VALID_ACTION_TYPES = {
            'hold_for_approval', 'auto_confirm', 'auto_cancel',
            'send_notification', 'send_webhook', 'create_ticket',
            'update_order_field', 'flag_fraud', 'assign_carrier',
            'add_order_tag', 'notify_ops', 'trigger_report',
            'generate_po', 'escalate_to_manager',
        }
        for i, action in enumerate(value):
            if not isinstance(action, dict):
                raise serializers.ValidationError(f'action[{i}] must be a dict')
            if 'type' not in action:
                raise serializers.ValidationError(f'action[{i}] missing type')
            if action['type'] not in VALID_ACTION_TYPES:
                raise serializers.ValidationError(
                    f'action[{i}].type must be one of {VALID_ACTION_TYPES}'
                )
        return value

    def validate_trigger_event(self, value):
        valid = [choice[0] for choice in WorkflowRule.TRIGGER_EVENT_CHOICES]
        if value not in valid:
            raise serializers.ValidationError(
                f'trigger_event must be one of: {valid}'
            )
        return value


class WorkflowRuleVersionSerializer(serializers.ModelSerializer):
    """Serializer for immutable WorkflowRuleVersion snapshots."""
    rule_name = serializers.CharField(source='rule.name', read_only=True)

    class Meta:
        model = WorkflowRuleVersion
        fields = [
            'id', 'rule', 'rule_name', 'version_number',
            'rule_snapshot', 'change_summary', 'created_at',
        ]
        read_only_fields = fields


class WorkflowExecutionSerializer(serializers.ModelSerializer):
    """Serializer for immutable WorkflowExecution audit logs."""
    rule_name = serializers.CharField(source='rule.name', read_only=True, default=None)

    class Meta:
        model = WorkflowExecution
        fields = [
            'id', 'rule', 'rule_name', 'trigger_event', 'entity_type',
            'entity_id', 'conditions_passed', 'actions_executed',
            'total_duration_ms', 'had_failures', 'skip_reason', 'created_at',
        ]
        read_only_fields = fields


class WebhookEndpointSerializer(serializers.ModelSerializer):
    """Serializer for WebhookEndpoint with validation."""

    class Meta:
        model = WebhookEndpoint
        fields = [
            'id', 'tenant', 'name', 'url', 'subscribed_events', 'is_active',
            'consecutive_failure_count', 'last_success_at', 'last_failure_at',
            'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'consecutive_failure_count',
            'last_success_at', 'last_failure_at', 'created_at', 'updated_at',
        ]

    def validate_url(self, value):
        if not value.startswith(('https://', 'http://localhost', 'http://127.')):
            raise serializers.ValidationError(
                'Webhook URLs must use HTTPS (http://localhost and 127.x allowed for dev)'
            )
        return value


class WebhookDeliveryLogSerializer(serializers.ModelSerializer):
    """Serializer for audit log of webhook deliveries."""
    endpoint_name = serializers.CharField(source='endpoint.name', read_only=True)

    class Meta:
        model = WebhookDeliveryLog
        fields = [
            'id', 'endpoint', 'endpoint_name', 'event_type', 'attempt_number',
            'http_status_code', 'response_body', 'latency_ms', 'success',
            'error_message', 'created_at',
        ]
        read_only_fields = fields


# ──────────────────────────────────────────────────────────────────
# Flow Builder Serializers
# ──────────────────────────────────────────────────────────────────


class FlowDefinitionSerializer(serializers.ModelSerializer):
    class Meta:
        model = FlowDefinition
        fields = [
            'id', 'tenant', 'name', 'description', 'is_active', 'is_default',
            'canvas_json', 'version', 'published_at', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'version', 'published_at', 'created_at', 'updated_at']


class FlowStatusSerializer(serializers.ModelSerializer):
    class Meta:
        model = FlowStatus
        fields = [
            'id', 'tenant', 'flow', 'code', 'label', 'description', 'status_type',
            'color', 'sla_hours', 'sla_warning_hours', 'tax_trigger',
            'shipping_type_constraint', 'auto_notify_on_enter',
            'notification_template_code', 'position_x', 'position_y',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class FlowTransitionSerializer(serializers.ModelSerializer):
    class Meta:
        model = FlowTransition
        fields = [
            'id', 'tenant', 'flow', 'from_status', 'to_status', 'label',
            'role_required', 'requires_note', 'requires_reason', 'reason_choices',
            'trigger_workflow_event', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class FlowAssignmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = FlowAssignment
        fields = [
            'id', 'tenant', 'flow', 'scope', 'product_id', 'category_id',
            'channel', 'priority', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


# ──────────────────────────────────────────────────────────────────
# CustomTriggerDefinition Serializer
# ──────────────────────────────────────────────────────────────────


class CustomTriggerDefinitionSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomTriggerDefinition
        fields = [
            'id', 'tenant', 'event_code', 'label', 'description',
            'payload_schema', 'is_active', 'total_published', 'last_published_at',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'total_published', 'last_published_at', 'created_at', 'updated_at']


# ──────────────────────────────────────────────────────────────────
# DashboardLayout Serializer
# ──────────────────────────────────────────────────────────────────


class DashboardLayoutSerializer(serializers.ModelSerializer):
    class Meta:
        model = DashboardLayout
        fields = ['id', 'tenant', 'user', 'widgets_json', 'created_at', 'updated_at']
        read_only_fields = ['id', 'tenant', 'user', 'created_at', 'updated_at']
