from django.contrib import admin

from .models import ExpiryBatch, WarrantyClaim, WarrantyRecord


@admin.register(WarrantyRecord)
class WarrantyRecordAdmin(admin.ModelAdmin):
    list_display = ['product', 'customer', 'serial_number', 'start_date', 'expiry_date', 'is_active', 'claim_count']
    list_filter = ['is_active']
    search_fields = ['serial_number']


@admin.register(WarrantyClaim)
class WarrantyClaimAdmin(admin.ModelAdmin):
    list_display = ['warranty', 'customer', 'status', 'created_at']
    list_filter = ['status']


@admin.register(ExpiryBatch)
class ExpiryBatchAdmin(admin.ModelAdmin):
    list_display = ['product', 'batch_number', 'expiry_date', 'quantity_remaining', 'location']
    search_fields = ['batch_number']
    ordering = ['expiry_date']
