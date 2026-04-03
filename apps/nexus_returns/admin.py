from django.contrib import admin

from .models import Return, ReturnLineItem, ReturnShipment


class ReturnLineItemInline(admin.TabularInline):
    model = ReturnLineItem
    extra = 0
    readonly_fields = ['created_at']


class ReturnShipmentInline(admin.StackedInline):
    model = ReturnShipment
    extra = 0
    readonly_fields = ['created_at']


@admin.register(Return)
class ReturnAdmin(admin.ModelAdmin):
    list_display = [
        'order', 'customer', 'reason', 'status', 'ai_verdict',
        'ai_confidence', 'refund_amount_paise', 'created_at',
    ]
    list_filter = ['status', 'reason']
    search_fields = ['order__order_number']
    readonly_fields = [
        'ai_verdict', 'ai_confidence', 'ai_reasoning',
        'qc_result', 'qc_notes', 'created_at', 'updated_at',
    ]
    inlines = [ReturnLineItemInline, ReturnShipmentInline]


@admin.register(ReturnShipment)
class ReturnShipmentAdmin(admin.ModelAdmin):
    list_display = ['return_request', 'carrier', 'awb', 'pickup_scheduled_at', 'received_at']
    search_fields = ['awb']
