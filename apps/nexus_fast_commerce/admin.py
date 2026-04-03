from django.contrib import admin

from .models import DarkStore, DarkStoreInventory, DeliverySlot, HyperlocalZone


@admin.register(HyperlocalZone)
class HyperlocalZoneAdmin(admin.ModelAdmin):
    list_display = ['name', 'dark_store', 'radius_km', 'max_delivery_minutes', 'is_active']
    list_filter = ['is_active']


@admin.register(DeliverySlot)
class DeliverySlotAdmin(admin.ModelAdmin):
    list_display = ['zone', 'date', 'start_time', 'end_time', 'booked_count', 'max_orders']
    list_filter = ['date', 'is_active']


@admin.register(DarkStore)
class DarkStoreAdmin(admin.ModelAdmin):
    list_display = ['name', 'code', 'city', 'pincode', 'is_active', 'current_order_count']
    list_filter = ['city', 'is_active']
    search_fields = ['name', 'code']


@admin.register(DarkStoreInventory)
class DarkStoreInventoryAdmin(admin.ModelAdmin):
    list_display = ['dark_store', 'product', 'quantity', 'reorder_point', 'max_stock']
    search_fields = ['product__sku']
