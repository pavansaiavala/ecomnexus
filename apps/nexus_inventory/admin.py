from django.contrib import admin

from .models import (
    InventoryTransaction,
    PlatformInventory,
    PlatformThreshold,
    StockBucket,
    TransferOrder,
)


@admin.register(StockBucket)
class StockBucketAdmin(admin.ModelAdmin):
    list_display = ['product', 'variant', 'warehouse', 'bucket_type', 'quantity', 'tenant']
    list_filter = ['bucket_type', 'warehouse']
    search_fields = ['product__sku']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(PlatformInventory)
class PlatformInventoryAdmin(admin.ModelAdmin):
    list_display = [
        'product', 'platform', 'confirmed_qty', 'in_transit_qty',
        'days_of_supply', 'last_synced_at',
    ]
    list_filter = ['platform']
    search_fields = ['product__sku']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(InventoryTransaction)
class InventoryTransactionAdmin(admin.ModelAdmin):
    list_display = ['product', 'quantity', 'reason', 'reference_type', 'created_at']
    list_filter = ['reference_type']
    search_fields = ['product__sku', 'reason']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(TransferOrder)
class TransferOrderAdmin(admin.ModelAdmin):
    list_display = [
        'from_warehouse', 'to_platform', 'qty_sent', 'qty_confirmed',
        'status', 'carrier_awb',
    ]
    list_filter = ['status', 'to_platform']
    search_fields = ['carrier_awb']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(PlatformThreshold)
class PlatformThresholdAdmin(admin.ModelAdmin):
    list_display = [
        'product', 'platform', 'reorder_point', 'safety_stock',
        'max_stock', 'lead_time_days',
    ]
    list_filter = ['platform']
    search_fields = ['product__sku']
    readonly_fields = ['created_at', 'updated_at']
