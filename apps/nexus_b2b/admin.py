from django.contrib import admin

from .models import B2BAccount, B2BPriceTier, B2BPurchaseOrder


@admin.register(B2BAccount)
class B2BAccountAdmin(admin.ModelAdmin):
    list_display = ['company_name', 'customer', 'credit_limit_paise', 'outstanding_paise', 'payment_terms']
    search_fields = ['company_name', 'gstin']


@admin.register(B2BPurchaseOrder)
class B2BPurchaseOrderAdmin(admin.ModelAdmin):
    list_display = ['po_number', 'b2b_account', 'total_paise', 'status', 'credit_check_passed']
    list_filter = ['status']
    search_fields = ['po_number']


@admin.register(B2BPriceTier)
class B2BPriceTierAdmin(admin.ModelAdmin):
    list_display = ['product', 'b2b_account', 'min_quantity', 'price_paise']
