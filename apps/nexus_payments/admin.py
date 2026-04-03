from django.contrib import admin

from .models import CODRemittance, Payment, PaymentLink, Refund


class RefundInline(admin.TabularInline):
    model = Refund
    extra = 0
    fields = ['amount_paise', 'reason', 'gateway_ref', 'status', 'completed_at']
    readonly_fields = ['initiated_at', 'completed_at']


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = [
        'gateway_ref', 'amount_paise', 'currency', 'method',
        'gateway', 'status', 'captured_at', 'tenant',
    ]
    list_filter = ['status', 'method', 'gateway']
    search_fields = ['gateway_ref', 'order_id']
    readonly_fields = ['created_at', 'updated_at', 'captured_at', 'webhook_payload']
    inlines = [RefundInline]


@admin.register(Refund)
class RefundAdmin(admin.ModelAdmin):
    list_display = ['payment', 'amount_paise', 'reason', 'status', 'initiated_at', 'completed_at']
    list_filter = ['status']
    search_fields = ['gateway_ref', 'payment__gateway_ref']
    readonly_fields = ['initiated_at', 'completed_at', 'created_at', 'updated_at']


@admin.register(PaymentLink)
class PaymentLinkAdmin(admin.ModelAdmin):
    list_display = ['order_id', 'amount_paise', 'gateway', 'expires_at', 'paid_at']
    list_filter = ['gateway']
    readonly_fields = ['created_at', 'updated_at', 'paid_at']


@admin.register(CODRemittance)
class CODRemittanceAdmin(admin.ModelAdmin):
    list_display = [
        'awb', 'carrier', 'expected_paise', 'received_paise',
        'discrepancy_paise', 'status', 'remittance_date',
    ]
    list_filter = ['status', 'carrier']
    search_fields = ['awb', 'remittance_ref']
    readonly_fields = ['created_at', 'updated_at']
