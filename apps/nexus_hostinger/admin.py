from django.contrib import admin

from .models import (
    HostingerConnection,
    HostingerInventoryMapping,
    HostingerOrderMapping,
    HostingerWebhookLog,
)


@admin.register(HostingerConnection)
class HostingerConnectionAdmin(admin.ModelAdmin):
    list_display = ('site_url', 'tenant', 'is_active', 'created_at')
    list_filter = ('is_active', 'created_at')
    search_fields = ('site_url', 'site_id')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(HostingerOrderMapping)
class HostingerOrderMappingAdmin(admin.ModelAdmin):
    list_display = ('hostinger_order_id', 'nexus_order', 'hostinger_status', 'created_at')
    list_filter = ('hostinger_status', 'created_at')
    search_fields = ('hostinger_order_id', 'hostinger_order_number', 'nexus_order__order_number')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(HostingerWebhookLog)
class HostingerWebhookLogAdmin(admin.ModelAdmin):
    list_display = ('event_type', 'status', 'hostinger_delivery_id', 'created_at')
    list_filter = ('status', 'event_type', 'created_at')
    search_fields = ('hostinger_delivery_id', 'event_type')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(HostingerInventoryMapping)
class HostingerInventoryMappingAdmin(admin.ModelAdmin):
    list_display = ('hostinger_inventory_item_id', 'product', 'variant', 'is_active', 'last_synced_at')
    list_filter = ('is_active', 'last_synced_at')
    search_fields = ('hostinger_inventory_item_id', 'hostinger_product_id', 'product__sku')
    readonly_fields = ('created_at', 'updated_at')
