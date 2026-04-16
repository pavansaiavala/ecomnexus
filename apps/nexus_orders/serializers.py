from rest_framework import serializers

from apps.nexus_orders.models import (
    BulkOperation,
    Order,
    OrderChannel,
    OrderLineItem,
    OrderNote,
    OrderStatus,
    OrderStatusHistory,
    CancellationPolicy,
)
from apps.nexus_orders.services.order_factory import OrderFactory


class OrderLineItemSerializer(serializers.ModelSerializer):
    unit_price_rupees = serializers.SerializerMethodField()
    line_total_rupees = serializers.SerializerMethodField()
    effective_quantity = serializers.IntegerField(read_only=True)
    margin_rupees = serializers.SerializerMethodField()

    class Meta:
        model = OrderLineItem
        fields = [
            'id', 'sku', 'product_name', 'variant_name', 'hsn_code',
            'product_image_url', 'quantity', 'cancelled_quantity',
            'unit_price_paise', 'unit_price_rupees',
            'compare_price_paise', 'line_discount_paise',
            'line_total_paise', 'line_total_rupees',
            'tax_paise', 'cgst_paise', 'sgst_paise', 'igst_paise',
            'cost_price_paise', 'effective_quantity', 'margin_rupees',
            'production_job_id', 'custom_spec',
            'fulfilled_quantity', 'returned_quantity',
            'created_at', 'updated_at',
        ]

    def get_unit_price_rupees(self, obj):
        return obj.unit_price_paise / 100

    def get_line_total_rupees(self, obj):
        return obj.line_total_paise / 100

    def get_margin_rupees(self, obj):
        return obj.margin_paise / 100


class OrderStatusHistorySerializer(serializers.ModelSerializer):
    changed_by = serializers.SerializerMethodField()

    class Meta:
        model = OrderStatusHistory
        fields = [
            'id', 'from_status', 'to_status', 'changed_by',
            'reason', 'automation_trigger', 'notes', 'metadata',
            'created_at',
        ]

    def get_changed_by(self, obj):
        if obj.changed_by:
            return {
                'id': str(obj.changed_by.id),
                'email': obj.changed_by.email,
                'full_name': obj.changed_by.full_name,
            }
        return None


class OrderNoteSerializer(serializers.ModelSerializer):
    added_by = serializers.SerializerMethodField()

    class Meta:
        model = OrderNote
        fields = ['id', 'note', 'is_pinned', 'added_by', 'created_at', 'updated_at']

    def get_added_by(self, obj):
        if obj.added_by:
            return {
                'id': str(obj.added_by.id),
                'email': obj.added_by.email,
                'full_name': obj.added_by.full_name,
            }
        return None


class OrderListSerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(source='customer.name', read_only=True)
    customer_phone = serializers.CharField(source='customer.phone', read_only=True)
    grand_total_rupees = serializers.FloatField(read_only=True)
    item_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Order
        fields = [
            'id', 'order_number', 'channel', 'status',
            'customer_name', 'customer_phone',
            'payment_method', 'payment_status',
            'grand_total_paise', 'grand_total_rupees',
            'item_count', 'created_at', 'dispatched_at',
            'ai_risk_score', 'is_cod',
        ]


class OrderDetailSerializer(serializers.ModelSerializer):
    line_items = OrderLineItemSerializer(many=True, read_only=True)
    status_history = OrderStatusHistorySerializer(many=True, read_only=True)
    notes = OrderNoteSerializer(many=True, read_only=True)
    available_transitions = serializers.SerializerMethodField()
    customer_name = serializers.CharField(source='customer.name', read_only=True)
    customer_phone = serializers.CharField(source='customer.phone', read_only=True)
    customer_email = serializers.CharField(source='customer.email', read_only=True)

    # Convert paise to rupees for display
    subtotal_rupees = serializers.SerializerMethodField()
    discount_rupees = serializers.SerializerMethodField()
    coupon_discount_rupees = serializers.SerializerMethodField()
    shipping_rupees = serializers.SerializerMethodField()
    tax_rupees = serializers.SerializerMethodField()
    grand_total_rupees = serializers.SerializerMethodField()
    cod_charge_rupees = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            'id', 'order_number', 'channel', 'fulfilment_type',
            'external_order_id', 'status', 'prev_status',
            'customer', 'customer_name', 'customer_phone', 'customer_email',
            'shipping_address', 'billing_address',
            'payment_method', 'payment_status', 'comm_channel',
            'subtotal_paise', 'subtotal_rupees',
            'discount_paise', 'discount_rupees',
            'coupon_discount_paise', 'coupon_discount_rupees',
            'shipping_paise', 'shipping_rupees',
            'tax_paise', 'tax_rupees',
            'cgst_paise', 'sgst_paise', 'igst_paise', 'cess_paise',
            'grand_total_paise', 'grand_total_rupees',
            'cod_charge_paise', 'cod_charge_rupees',
            'gift_wrap_paise', 'currency',
            'selected_carrier_code', 'carrier_recommendation',
            'ai_risk_score', 'ai_risk_flags',
            'is_cod', 'cod_verified',
            'seller_state_code', 'buyer_state_code', 'is_interstate',
            'warehouse_id', 'operator_notes', 'cancellation_reason',
            'confirmed_at', 'packed_at', 'dispatched_at', 'delivered_at',
            'cancelled_at', 'tags', 'custom_fields', 'source_metadata',
            'line_items', 'status_history', 'notes',
            'available_transitions',
            'created_at', 'updated_at',
        ]

    def get_available_transitions(self, obj):
        from apps.nexus_orders.services.status_engine import StatusEngine
        return [s.value for s in StatusEngine.available_transitions(obj)]

    def get_subtotal_rupees(self, obj):
        return obj.subtotal_paise / 100

    def get_discount_rupees(self, obj):
        return obj.discount_paise / 100

    def get_coupon_discount_rupees(self, obj):
        return obj.coupon_discount_paise / 100

    def get_shipping_rupees(self, obj):
        return obj.shipping_paise / 100

    def get_tax_rupees(self, obj):
        return obj.tax_paise / 100

    def get_grand_total_rupees(self, obj):
        return obj.grand_total_paise / 100

    def get_cod_charge_rupees(self, obj):
        return obj.cod_charge_paise / 100


class OrderLineItemInputSerializer(serializers.Serializer):
    product_id = serializers.UUIDField()
    variant_id = serializers.UUIDField(required=False, allow_null=True)
    quantity = serializers.IntegerField(min_value=1)
    unit_price_paise = serializers.IntegerField(min_value=0)
    line_discount_paise = serializers.IntegerField(required=False, default=0)
    custom_spec = serializers.DictField(required=False, default=dict)


class OrderCreateSerializer(serializers.Serializer):
    customer = serializers.DictField()
    shipping_address = serializers.DictField()
    billing_address = serializers.DictField(required=False)
    items = OrderLineItemInputSerializer(many=True)
    payment_method = serializers.ChoiceField(choices=[
        ('COD', 'Cash on Delivery'),
        ('UPI', 'UPI'),
        ('CARD', 'Card'),
        ('NET_BANKING', 'Net Banking'),
        ('WALLET', 'Wallet'),
        ('PREPAID', 'Prepaid'),
    ])
    comm_channel = serializers.ChoiceField(choices=[
        ('EMAIL_SMS', 'Email + SMS'),
        ('WHATSAPP', 'WhatsApp'),
        ('EMAIL_ONLY', 'Email Only'),
        ('NONE', 'No Notifications'),
    ], default='EMAIL_SMS')
    checkout_token = serializers.CharField(required=True)
    operator_notes = serializers.CharField(required=False, allow_blank=True)
    tags = serializers.ListField(child=serializers.CharField(), required=False, default=list)

    def validate_checkout_token(self, value):
        if not value or len(value) < 10:
            raise serializers.ValidationError("Invalid checkout token format.")
        return value

    def validate(self, data):
        if not data.get('items'):
            raise serializers.ValidationError({"items": "At least one item is required."})
        return data

    def create(self, validated_data):
        tenant = self.context['request'].tenant
        return OrderFactory.create_from_payload(
            tenant=tenant,
            payload=validated_data,
            channel=OrderChannel.MANUAL,
            validate_token=True,
            created_by=self.context['request'].user,
        )


class CheckoutAssessSerializer(serializers.Serializer):
    customer_phone = serializers.CharField(required=False, allow_blank=True)
    cart_items = serializers.ListField(child=serializers.DictField())
    pincode = serializers.CharField()
    payment_method = serializers.CharField()
    order_value_paise = serializers.IntegerField()


class TransitionOrderSerializer(serializers.Serializer):
    new_status = serializers.ChoiceField(choices=[(s.value, s.label) for s in OrderStatus])
    reason = serializers.CharField(required=False, allow_blank=True)

    def validate_new_status(self, value):
        return value


class BulkOperationSerializer(serializers.ModelSerializer):
    class Meta:
        model = BulkOperation
        fields = [
            'id', 'operation_type', 'order_ids', 'order_numbers',
            'total_count', 'success_count', 'failed_count',
            'status', 'result_json', 'initiated_by', 'created_at', 'completed_at',
        ]
        read_only_fields = [
            'total_count', 'success_count', 'failed_count',
            'status', 'result_json', 'initiated_by', 'completed_at',
        ]


class DashboardStatsSerializer(serializers.Serializer):
    today_order_count = serializers.IntegerField()
    today_revenue_rupees = serializers.FloatField()
    ongoing_order_count = serializers.IntegerField()
    pending_dispatch_count = serializers.IntegerField()
    in_transit_count = serializers.IntegerField()
    high_risk_count = serializers.IntegerField()
    cod_pending_count = serializers.IntegerField()


# ── Phase 5: SLA, Cancellation, Priority Serializers ───────────────────


class SLAAlertSerializer(serializers.Serializer):
    """Serializer for SLA alert notifications."""
    order_id = serializers.UUIDField()
    order_number = serializers.CharField()
    status = serializers.CharField()
    sla_ship_deadline = serializers.DateTimeField(read_only=True)
    sla_deliver_deadline = serializers.DateTimeField(read_only=True)
    time_remaining_minutes = serializers.IntegerField(read_only=True)
    breach_severity = serializers.CharField()  # LOW, MEDIUM, HIGH, CRITICAL


class OrderPrioritySerializer(serializers.Serializer):
    """Serializer for updating order priority."""
    order_id = serializers.UUIDField(required=True)
    priority = serializers.ChoiceField(
        choices=['LOW', 'NORMAL', 'HIGH', 'URGENT'],
        required=True
    )
    reason = serializers.CharField(required=False, allow_blank=True)


class CancellationPolicySerializer(serializers.ModelSerializer):
    """Serializer for CancellationPolicy model."""
    class Meta:
        model = CancellationPolicy
        fields = [
            'id', 'tenant', 'approval_required_above_paise',
            'blocked_after_status', 'allow_customer_self_cancel',
            'auto_refund_on_cancel', 'cancellation_window_hours',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']
