from rest_framework import serializers

from .models import Return, ReturnLineItem, ReturnShipment, ReturnPolicy, ReturnExchange


class ReturnLineItemSerializer(serializers.ModelSerializer):
    sku = serializers.CharField(source='order_line_item.sku', read_only=True)
    product_name = serializers.CharField(source='order_line_item.product_name', read_only=True)

    class Meta:
        model = ReturnLineItem
        fields = [
            'id', 'return_request', 'order_line_item', 'sku',
            'product_name', 'quantity', 'reason', 'created_at',
        ]
        read_only_fields = ['id', 'created_at']


class ReturnShipmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = ReturnShipment
        fields = [
            'id', 'return_request', 'carrier', 'awb',
            'pickup_scheduled_at', 'picked_up_at',
            'received_at', 'qc_completed_at', 'created_at',
        ]
        read_only_fields = ['id', 'created_at']


class ReturnSerializer(serializers.ModelSerializer):
    line_items = ReturnLineItemSerializer(many=True, read_only=True)
    shipment = ReturnShipmentSerializer(read_only=True)

    class Meta:
        model = Return
        fields = [
            'id', 'tenant', 'order', 'customer', 'reason', 'reason_detail',
            'status', 'images_json', 'ai_verdict', 'ai_confidence',
            'ai_reasoning', 'approved_by', 'refund_amount_paise',
            'qc_result', 'qc_notes', 'qc_photos_json', 'qc_grade',
            'line_items', 'shipment', 'created_at', 'updated_at',
            'label_url', 'label_generated_at', 'received_at_warehouse',
            'closed_at', 'return_policy_id',
        ]
        read_only_fields = [
            'id', 'tenant', 'ai_verdict', 'ai_confidence', 'ai_reasoning',
            'approved_by', 'qc_result', 'qc_notes', 'qc_photos_json', 'qc_grade',
            'created_at', 'updated_at', 'label_generated_at', 'closed_at',
        ]


class ReturnListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Return
        fields = [
            'id', 'order', 'reason', 'status', 'ai_verdict',
            'ai_confidence', 'refund_amount_paise', 'created_at',
        ]


class ReturnCreateSerializer(serializers.Serializer):
    order_id = serializers.UUIDField()
    reason = serializers.ChoiceField(choices=Return.REASON_CHOICES)
    reason_detail = serializers.CharField(required=False, default='')
    images_json = serializers.ListField(child=serializers.URLField(), required=False, default=list)
    line_items = serializers.ListField(
        child=serializers.DictField(), required=False, default=list,
    )


class ReturnPolicySerializer(serializers.ModelSerializer):
    class Meta:
        model = ReturnPolicy
        fields = ['id', 'tenant', 'name', 'return_window_days', 'reason_overrides_json',
                  'max_returns_per_order', 'auto_approve_below_paise', 'grade_b_refund_pct',
                  'allow_exchange', 'is_active', 'created_at', 'updated_at']
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class ReturnExchangeSerializer(serializers.ModelSerializer):
    class Meta:
        model = ReturnExchange
        fields = ['id', 'return_request', 'replacement_order', 'replacement_sku',
                  'replacement_size', 'status', 'notes', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']
