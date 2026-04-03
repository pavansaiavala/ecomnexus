from django.contrib import admin

from .models import (
    CarrierReconciliation,
    Invoice,
    PlatformSettlement,
    SettlementFile,
    TaxRule,
)


@admin.register(TaxRule)
class TaxRuleAdmin(admin.ModelAdmin):
    list_display = [
        'hsn_code', 'product_type', 'intra_state_rate',
        'inter_state_rate', 'cess_rate', 'effective_from', 'tenant',
    ]
    search_fields = ['hsn_code', 'product_type']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(Invoice)
class InvoiceAdmin(admin.ModelAdmin):
    list_display = [
        'number', 'order_id', 'grand_total_paise', 'is_cancelled',
        'irn', 'tenant', 'created_at',
    ]
    list_filter = ['is_cancelled', 'reverse_charge', 'tax_exempt']
    search_fields = ['number', 'gstin_buyer', 'gstin_seller']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(CarrierReconciliation)
class CarrierReconciliationAdmin(admin.ModelAdmin):
    list_display = [
        'carrier', 'type', 'expected_paise', 'actual_paise',
        'difference_paise', 'status', 'created_at',
    ]
    list_filter = ['type', 'status', 'carrier']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(SettlementFile)
class SettlementFileAdmin(admin.ModelAdmin):
    list_display = [
        'source', 'carrier', 'platform', 'period_start', 'period_end',
        'total_rows', 'matched_count', 'discrepancy_count', 'processed_at',
    ]
    list_filter = ['source']
    readonly_fields = ['processed_at', 'created_at', 'updated_at']


@admin.register(PlatformSettlement)
class PlatformSettlementAdmin(admin.ModelAdmin):
    list_display = [
        'platform', 'settlement_ref', 'gross_paise', 'net_payout_paise',
        'order_count', 'period_start', 'period_end',
    ]
    list_filter = ['platform']
    search_fields = ['settlement_ref']
    readonly_fields = ['created_at', 'updated_at']
