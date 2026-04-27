from django.contrib import admin

from .models import (
    DukaanConnection,
    DukaanInventoryMapping,
    DukaanOrderMapping,
    DukaanWebhookLog,
)


@admin.register(DukaanConnection)
class DukaanConnectionAdmin(admin.ModelAdmin):
    list_display = ('store_url', 'tenant', 'is_active', 'created_at')
    list_filter = ('is_active', 'created_at')
    search_fields = ('store_url', 'store_id')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(DukaanOrderMapping)
class DukaanOrderMappingAdmin(admin.ModelAdmin):
    list_display = ('dukaan_order_id', 'nexus_order', 'dukaan_status', 'created_at')
    list_filter = ('dukaan_status', 'created_at')
    search_fields = ('dukaan_order_id', 'dukaan_order_number', 'nexus_order__order_number')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(DukaanWebhookLog)
class DukaanWebhookLogAdmin(admin.ModelAdmin):
    list_display = ('event_type', 'status', 'dukaan_delivery_id', 'created_at')
    list_filter = ('status', 'event_type', 'created_at')
    search_fields = ('dukaan_delivery_id', 'event_type')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(DukaanInventoryMapping)
class DukaanInventoryMappingAdmin(admin.ModelAdmin):
    list_display = ('dukaan_product_id', 'product', 'variant', 'is_active', 'last_synced_at')
    list_filter = ('is_active', 'last_synced_at')
    search_fields = ('dukaan_product_id', 'product__sku')
    readonly_fields = ('created_at', 'updated_at')
