from django.contrib import admin

from apps.nexus_logistics.models import (
    NDR,
    Carrier,
    CarrierRoutingRule,
    Manifest,
    Shipment,
    ShipmentEvent,
)


@admin.register(Carrier)
class CarrierAdmin(admin.ModelAdmin):
    list_display = [
        'code', 'display_name', 'is_active', 'is_default',
        'api_type', 'supports_cod', 'ndr_max_attempts'
    ]
    list_filter = ['is_active', 'api_type', 'supports_cod']
    search_fields = ['code', 'name', 'display_name']
    fieldsets = (
        ('Basic', {
            'fields': ('code', 'name', 'display_name', 'is_active', 'is_default')
        }),
        ('API Configuration', {
            'fields': ('api_type', 'api_base_url', 'api_key', 'api_secret'),
            'classes': ('collapse',)
        }),
        ('Capabilities', {
            'fields': ('supports_cod', 'supports_prepaid', 'supports_reverse')
        }),
        ('NDR Settings', {
            'fields': ('ndr_max_attempts', 'ndr_auto_retry', 'ndr_retry_interval_hours')
        }),
        ('Rate Card', {
            'fields': ('base_rate_paise', 'weight_rate_per_500g_paise', 'cod_charge_paise')
        }),
    )


class ShipmentEventInline(admin.TabularInline):
    model = ShipmentEvent
    extra = 0
    readonly_fields = [
        'event_type', 'event_code', 'event_description',
        'location', 'event_timestamp', 'synced_at'
    ]
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Shipment)
class ShipmentAdmin(admin.ModelAdmin):
    list_display = [
        'awb', 'order', 'carrier', 'status', 'shipment_type',
        'weight_declared_g', 'delivered_at', 'created_at'
    ]
    list_filter = ['status', 'shipment_type', 'carrier', 'created_at']
    search_fields = ['awb', 'order__order_number']
    readonly_fields = ['awb', 'created_at', 'updated_at']
    inlines = [ShipmentEventInline]
    date_hierarchy = 'created_at'


@admin.register(Manifest)
class ManifestAdmin(admin.ModelAdmin):
    list_display = [
        'manifest_number', 'carrier', 'status', 'shipment_count',
        'pickup_date', 'picked_up_at', 'created_at'
    ]
    list_filter = ['status', 'carrier', 'pickup_date']
    search_fields = ['manifest_number']
    filter_horizontal = ['shipments']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(NDR)
class NDRAdmin(admin.ModelAdmin):
    list_display = [
        'shipment', 'attempt_number', 'status', 'reason',
        'ai_verdict', 'ai_confidence', 'reported_at'
    ]
    list_filter = ['status', 'reason', 'ai_verdict', 'reported_at']
    search_fields = ['shipment__awb', 'reason_description']
    readonly_fields = ['reported_at', 'created_at']


@admin.register(CarrierRoutingRule)
class CarrierRoutingRuleAdmin(admin.ModelAdmin):
    list_display = ['name', 'carrier', 'priority', 'is_active', 'condition_operator']
    list_filter = ['is_active', 'condition_operator']
    search_fields = ['name']
