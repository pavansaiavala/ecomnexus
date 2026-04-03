from django.contrib import admin

from .models import MarketplaceOrder, MarketplacePnL, PlatformFee


@admin.register(MarketplaceOrder)
class MarketplaceOrderAdmin(admin.ModelAdmin):
    list_display = [
        'platform', 'external_order_id', 'sku', 'qty',
        'selling_price_paise', 'net_payout_paise', 'status', 'order_date',
    ]
    list_filter = ['platform', 'status']
    search_fields = ['external_order_id', 'sku']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(PlatformFee)
class PlatformFeeAdmin(admin.ModelAdmin):
    list_display = [
        'platform', 'sku', 'date', 'storage_fee_paise',
        'positioning_fee_paise', 'other_fees_paise',
    ]
    list_filter = ['platform']
    search_fields = ['sku']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(MarketplacePnL)
class MarketplacePnLAdmin(admin.ModelAdmin):
    list_display = [
        'platform', 'sku', 'period', 'period_date',
        'revenue_paise', 'true_margin_paise', 'true_margin_pct',
    ]
    list_filter = ['platform', 'period']
    search_fields = ['sku']
    readonly_fields = ['created_at', 'updated_at']
