from django.contrib import admin

from apps.nexus_orders.models import (
    BulkOperation,
    Order,
    OrderLineItem,
    OrderNote,
    OrderStatus,
    OrderStatusHistory,
)
from apps.nexus_orders.services.status_engine import InvalidStatusTransition


class OrderLineItemInline(admin.TabularInline):
    model = OrderLineItem
    extra = 0
    readonly_fields = [
        'sku', 'product_name', 'variant_name', 'quantity',
        'unit_price_paise', 'line_total_paise',
    ]


class OrderStatusHistoryInline(admin.TabularInline):
    model = OrderStatusHistory
    extra = 0
    readonly_fields = [
        'from_status', 'to_status', 'changed_by',
        'reason', 'automation_trigger', 'created_at',
    ]
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


class OrderNoteInline(admin.TabularInline):
    model = OrderNote
    extra = 1
    readonly_fields = ['added_by', 'created_at']


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = [
        'order_number', 'status', 'channel', 'customer_phone',
        'payment_method', 'grand_total_rupees_display',
        'ai_risk_score', 'created_at'
    ]
    list_filter = [
        'status', 'channel', 'payment_method', 'fulfilment_type',
        'is_cod', 'created_at'
    ]
    search_fields = [
        'order_number', 'customer__phone', 'customer__email',
        'external_order_id'
    ]
    readonly_fields = [
        'order_number', 'created_at', 'updated_at',
        'confirmed_at', 'packed_at', 'dispatched_at', 'delivered_at',
        'ai_risk_score', 'ai_risk_flags', 'checkout_intelligence_response'
    ]
    inlines = [OrderLineItemInline, OrderStatusHistoryInline, OrderNoteInline]
    date_hierarchy = 'created_at'
    ordering = ['-created_at']

    def grand_total_rupees_display(self, obj):
        return f"₹{obj.grand_total_paise / 100:,.2f}"
    grand_total_rupees_display.short_description = 'Total'

    def customer_phone(self, obj):
        return obj.customer.phone if obj.customer else '-'
    customer_phone.short_description = 'Phone'

    # Admin action: transition selected orders to CONFIRMED
    @admin.action(description='Confirm selected orders')
    def confirm_orders(self, request, queryset):
        for order in queryset.filter(status=OrderStatus.PENDING_PAYMENT):
            try:
                order.transition_to(
                    OrderStatus.CONFIRMED,
                    changed_by=request.user,
                    automation_trigger='admin_bulk_confirm'
                )
            except InvalidStatusTransition:
                pass

    # Admin action: transition selected orders to PROCESSING
    @admin.action(description='Mark as processing')
    def mark_processing(self, request, queryset):
        for order in queryset.filter(status=OrderStatus.CONFIRMED):
            try:
                order.transition_to(
                    OrderStatus.PROCESSING,
                    changed_by=request.user,
                    automation_trigger='admin_bulk_processing'
                )
            except InvalidStatusTransition:
                pass

    actions = [confirm_orders, mark_processing]


@admin.register(OrderLineItem)
class OrderLineItemAdmin(admin.ModelAdmin):
    list_display = [
        'order', 'sku', 'product_name', 'quantity',
        'unit_price_paise', 'line_total_paise'
    ]
    list_filter = ['created_at']
    search_fields = ['sku', 'product_name', 'order__order_number']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(OrderStatusHistory)
class OrderStatusHistoryAdmin(admin.ModelAdmin):
    list_display = [
        'order', 'from_status', 'to_status', 'changed_by', 'created_at'
    ]
    list_filter = ['to_status', 'created_at']
    search_fields = ['order__order_number', 'reason']
    readonly_fields = [
        'order', 'from_status', 'to_status', 'changed_by',
        'reason', 'automation_trigger', 'metadata', 'created_at'
    ]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(OrderNote)
class OrderNoteAdmin(admin.ModelAdmin):
    list_display = ['order', 'note_preview', 'is_pinned', 'added_by', 'created_at']
    list_filter = ['is_pinned', 'created_at']
    search_fields = ['note', 'order__order_number']

    def note_preview(self, obj):
        return obj.note[:50] + '...' if len(obj.note) > 50 else obj.note
    note_preview.short_description = 'Note'


@admin.register(BulkOperation)
class BulkOperationAdmin(admin.ModelAdmin):
    list_display = [
        'operation_type', 'total_count', 'success_count', 'failed_count',
        'status', 'initiated_by', 'created_at'
    ]
    list_filter = ['operation_type', 'status', 'created_at']
    readonly_fields = [
        'order_ids', 'order_numbers', 'total_count', 'success_count',
        'failed_count', 'result_json', 'completed_at', 'created_at'
    ]
