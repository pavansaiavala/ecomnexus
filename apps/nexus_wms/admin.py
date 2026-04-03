from django.contrib import admin

from .models import BinLocation, CycleCount, PickTask, WarehouseZone


@admin.register(WarehouseZone)
class WarehouseZoneAdmin(admin.ModelAdmin):
    list_display = ['warehouse', 'name', 'zone_type', 'is_active', 'temperature_controlled']
    list_filter = ['zone_type', 'is_active']


@admin.register(BinLocation)
class BinLocationAdmin(admin.ModelAdmin):
    list_display = ['code', 'zone', 'row', 'shelf', 'position', 'current_sku_count']
    search_fields = ['code']


@admin.register(PickTask)
class PickTaskAdmin(admin.ModelAdmin):
    list_display = ['order_id', 'operator', 'status', 'started_at', 'completed_at']
    list_filter = ['status']


@admin.register(CycleCount)
class CycleCountAdmin(admin.ModelAdmin):
    list_display = ['warehouse', 'status', 'initiated_by', 'completed_at']
    list_filter = ['status']
