from django.contrib import admin

from .models import (
    WixConnection,
    WixInventoryMapping,
    WixOrderMapping,
    WixWebhookLog,
)


@admin.register(WixConnection)
class WixConnectionAdmin(admin.ModelAdmin):
    list_display = ('site_url', 'tenant', 'is_active', 'created_at')
    list_filter = ('is_active', 'created_at')
    search_fields = ('site_url', 'site_id')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(WixOrderMapping)
class WixOrderMappingAdmin(admin.ModelAdmin):
    list_display = ('wix_order_id', 'nexus_order', 'wix_status', 'created_at')
    list_filter = ('wix_status', 'created_at')
    search_fields = ('wix_order_id', 'wix_order_number', 'nexus_order__order_number')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(WixWebhookLog)
class WixWebhookLogAdmin(admin.ModelAdmin):
    list_display = ('event_type', 'status', 'wix_delivery_id', 'created_at')
    list_filter = ('status', 'event_type', 'created_at')
    search_fields = ('wix_delivery_id', 'event_type')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(WixInventoryMapping)
class WixInventoryMappingAdmin(admin.ModelAdmin):
    list_display = ('wix_inventory_item_id', 'product', 'variant', 'is_active', 'last_synced_at')
    list_filter = ('is_active', 'last_synced_at')
    search_fields = ('wix_inventory_item_id', 'wix_product_id', 'product__sku')
    readonly_fields = ('created_at', 'updated_at')
