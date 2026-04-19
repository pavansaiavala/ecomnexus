from django.contrib import admin

from .models import Coupon, CouponRedemption


@admin.register(Coupon)
class CouponAdmin(admin.ModelAdmin):
    list_display = [
        'code', 'name', 'coupon_type', 'value',
        'valid_from', 'valid_until',
        'times_used', 'max_uses_total',
        'is_active', 'stackable', 'priority', 'tenant',
    ]
    list_filter = ['coupon_type', 'is_active', 'stackable', 'new_customers_only']
    search_fields = ['code', 'name']
    readonly_fields = ['times_used', 'created_at', 'updated_at']
    filter_horizontal = ['applicable_products', 'applicable_categories']
    ordering = ['priority', '-created_at']

    fieldsets = (
        ('Basic Info', {
            'fields': ('tenant', 'code', 'name', 'coupon_type', 'value'),
        }),
        ('Discount Constraints', {
            'fields': ('min_order_value_paise', 'max_discount_paise'),
        }),
        ('Validity', {
            'fields': ('valid_from', 'valid_until', 'is_active'),
        }),
        ('Usage Limits', {
            'fields': ('max_uses_total', 'max_uses_per_customer', 'times_used'),
        }),
        ('Targeting', {
            'fields': (
                'applicable_products', 'applicable_categories',
                'applicable_channels', 'applicable_customer_tiers',
                'new_customers_only',
            ),
        }),
        ('Stacking', {
            'fields': ('stackable', 'priority'),
        }),
        ('Metadata', {
            'fields': ('created_at', 'updated_at', 'created_by'),
            'classes': ('collapse',),
        }),
    )


@admin.register(CouponRedemption)
class CouponRedemptionAdmin(admin.ModelAdmin):
    list_display = [
        'coupon', 'customer', 'order',
        'discount_applied_paise', 'redeemed_at',
    ]
    list_filter = ['coupon__coupon_type']
    search_fields = ['coupon__code', 'customer__phone', 'order__order_number']
    readonly_fields = [
        'coupon', 'customer', 'order',
        'discount_applied_paise', 'redeemed_at',
        'created_at', 'updated_at',
    ]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False
