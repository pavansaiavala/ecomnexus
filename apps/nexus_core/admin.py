from django.contrib import admin

from .models import (
    ApiKey,
    AuditLog,
    CustomTriggerDefinition,
    DashboardLayout,
    Domain,
    FeatureFlag,
    FlowAssignment,
    FlowDefinition,
    FlowStatus,
    FlowTransition,
    PluginConfig,
    Tenant,
    TenantSettings,
    User,
)

admin.site.site_header = 'Ecom Nexus — Internal Admin'
admin.site.site_title = 'Nexus Admin'
admin.site.index_title = 'Platform Operations'


@admin.register(Tenant)
class TenantAdmin(admin.ModelAdmin):
    list_display = ['name', 'schema_name', 'plan', 'region', 'is_active', 'created_at']
    list_filter = ['plan', 'region', 'is_active']
    search_fields = ['name', 'schema_name']
    readonly_fields = ['schema_name', 'created_at']
    actions = ['activate_tenants', 'deactivate_tenants']

    @admin.action(description='Activate selected tenants')
    def activate_tenants(self, request, queryset):
        queryset.update(is_active=True)

    @admin.action(description='Deactivate selected tenants')
    def deactivate_tenants(self, request, queryset):
        queryset.update(is_active=False)


@admin.register(Domain)
class DomainAdmin(admin.ModelAdmin):
    list_display = ['domain', 'tenant', 'is_primary']
    list_filter = ['is_primary']
    search_fields = ['domain']


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = ['email', 'first_name', 'last_name', 'tenant', 'role', 'is_active']
    list_filter = ['role', 'is_active', 'is_staff']
    search_fields = ['email', 'first_name', 'last_name']
    readonly_fields = ['created_at', 'updated_at', 'last_login_at']
    fieldsets = (
        (None, {'fields': ('email', 'password')}),
        ('Personal Info', {'fields': ('first_name', 'last_name', 'phone')}),
        ('Tenant & Role', {'fields': ('tenant', 'role', 'is_settings_admin')}),
        ('Permissions', {'fields': ('is_active', 'is_staff', 'is_superuser')}),
        ('Timestamps', {'fields': ('created_at', 'updated_at', 'last_login_at')}),
    )


@admin.register(TenantSettings)
class TenantSettingsAdmin(admin.ModelAdmin):
    list_display = ['key', 'data_type', 'is_sensitive', 'tenant', 'updated_at']
    list_filter = ['data_type', 'is_sensitive']
    search_fields = ['key', 'description']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(ApiKey)
class ApiKeyAdmin(admin.ModelAdmin):
    list_display = ['name', 'key_prefix', 'tenant', 'is_active', 'rate_limit_rpm', 'last_used_at']
    list_filter = ['is_active']
    search_fields = ['name', 'key_prefix']
    readonly_fields = ['key_prefix', 'key_hash', 'created_at', 'updated_at', 'last_used_at']


@admin.register(PluginConfig)
class PluginConfigAdmin(admin.ModelAdmin):
    list_display = ['plugin_name', 'tenant', 'is_active', 'activated_at', 'activated_by']
    list_filter = ['plugin_name', 'is_active']
    search_fields = ['plugin_name']
    readonly_fields = ['created_at', 'updated_at', 'activated_at']


@admin.register(FeatureFlag)
class FeatureFlagAdmin(admin.ModelAdmin):
    list_display = ['flag_name', 'tenant', 'is_enabled', 'rollout_percentage']
    list_filter = ['is_enabled']
    search_fields = ['flag_name', 'description']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ['action', 'model_name', 'user', 'tenant', 'created_at']
    list_filter = ['action', 'model_name']
    search_fields = ['object_id', 'user__email']

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def get_readonly_fields(self, request, obj=None):
        return [f.name for f in self.model._meta.fields]


# ──────────────────────────────────────────────────────────────────
# Flow Builder Admin
# ──────────────────────────────────────────────────────────────────


class FlowStatusInline(admin.TabularInline):
    model = FlowStatus
    extra = 0
    fields = ['code', 'label', 'status_type', 'color', 'sla_hours', 'position_x', 'position_y']


class FlowTransitionInline(admin.TabularInline):
    model = FlowTransition
    extra = 0
    fields = ['from_status', 'to_status', 'label', 'role_required', 'requires_note']


@admin.register(FlowDefinition)
class FlowDefinitionAdmin(admin.ModelAdmin):
    list_display = ['name', 'tenant', 'version', 'is_active', 'is_default', 'published_at', 'created_at']
    list_filter = ['is_active', 'is_default']
    search_fields = ['name', 'description']
    readonly_fields = ['version', 'published_at', 'created_at', 'updated_at']
    inlines = [FlowStatusInline, FlowTransitionInline]


@admin.register(FlowStatus)
class FlowStatusAdmin(admin.ModelAdmin):
    list_display = ['code', 'label', 'flow', 'status_type', 'color', 'sla_hours']
    list_filter = ['status_type']
    search_fields = ['code', 'label']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(FlowTransition)
class FlowTransitionAdmin(admin.ModelAdmin):
    list_display = ['flow', 'from_status', 'to_status', 'label', 'role_required']
    list_filter = ['flow']
    search_fields = ['label', 'trigger_workflow_event']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(FlowAssignment)
class FlowAssignmentAdmin(admin.ModelAdmin):
    list_display = ['flow', 'scope', 'channel', 'priority', 'tenant']
    list_filter = ['scope']
    readonly_fields = ['created_at', 'updated_at']


# ──────────────────────────────────────────────────────────────────
# CustomTriggerDefinition Admin
# ──────────────────────────────────────────────────────────────────


@admin.register(CustomTriggerDefinition)
class CustomTriggerDefinitionAdmin(admin.ModelAdmin):
    list_display = ['event_code', 'label', 'tenant', 'is_active', 'total_published', 'last_published_at']
    list_filter = ['is_active']
    search_fields = ['event_code', 'label', 'description']
    readonly_fields = ['total_published', 'last_published_at', 'created_at', 'updated_at']


# ──────────────────────────────────────────────────────────────────
# DashboardLayout Admin
# ──────────────────────────────────────────────────────────────────


@admin.register(DashboardLayout)
class DashboardLayoutAdmin(admin.ModelAdmin):
    list_display = ['user', 'tenant', 'created_at', 'updated_at']
    search_fields = ['user__email']
    readonly_fields = ['created_at', 'updated_at']
