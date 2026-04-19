import logging

from rest_framework import serializers

from .models import Return, ReturnLineItem, ReturnShipment, ReturnPolicy, ReturnExchange

logger = logging.getLogger(__name__)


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

    def validate_refund_amount_paise(self, value):
        """
        Enforce ORDER-SEC-001: refund_amount_paise must not exceed
        (order.total_paid_paise - order.total_refunded_paise).

        This validator is called when updating a Return's refund_amount_paise.
        """
        instance = self.instance
        if instance is None:
            return value

        order = instance.order
        max_refundable = order.total_paid_paise - order.total_refunded_paise

        if value > max_refundable:
            raise serializers.ValidationError({
                'error': {
                    'code': 'REFUND_EXCEEDS_AVAILABLE',
                    'message': (
                        f'Requested refund of {value} paise exceeds the maximum '
                        f'refundable amount of {max_refundable} paise '
                        f'(paid={order.total_paid_paise}, '
                        f'already_refunded={order.total_refunded_paise}).'
                    ),
                    'max_refundable_paise': max_refundable,
                }
            })
        return value


class ReturnListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Return
        fields = [
            'id', 'order', 'reason', 'status', 'ai_verdict',
            'ai_confidence', 'refund_amount_paise', 'created_at',
        ]


class ReturnCreateSerializer(serializers.Serializer):
    """
    Serializer for creating a new return request.

    Refund validation (ORDER-SEC-001 / FIN-082)
    --------------------------------------------
    If refund_amount_paise is supplied, it must not exceed
    order.total_paid_paise - order.total_refunded_paise.

    If not supplied, the refund amount will be computed server-side via
    calculate_refund_amount() when line_items are provided.
    """
    order_id = serializers.UUIDField()
    reason = serializers.ChoiceField(choices=Return.REASON_CHOICES)
    reason_detail = serializers.CharField(required=False, default='')
    images_json = serializers.ListField(child=serializers.URLField(), required=False, default=list)
    line_items = serializers.ListField(
        child=serializers.DictField(), required=False, default=list,
    )
    refund_amount_paise = serializers.IntegerField(
        required=False,
        min_value=0,
        help_text='Requested refund in paise. Must not exceed max refundable amount.',
    )

    def validate(self, data):
        from apps.nexus_orders.models import Order
        from apps.nexus_returns.utils import calculate_refund_amount

        request = self.context.get('request')
        tenant = request.tenant if request else None

        # Fetch order
        try:
            order_qs = Order.objects.filter(id=data['order_id'])
            if tenant:
                order_qs = order_qs.filter(tenant=tenant)
            order = order_qs.get()
        except Order.DoesNotExist:
            raise serializers.ValidationError({'order_id': 'Order not found.'})

        max_refundable = order.total_paid_paise - order.total_refunded_paise

        # Validate per-line-item return quantities
        for item in data.get('line_items', []):
            line_id = item.get('order_line_item_id')
            qty_to_return = int(item.get('quantity', 1))

            if qty_to_return < 1:
                raise serializers.ValidationError({
                    'line_items': f'Return quantity must be at least 1 (got {qty_to_return}).'
                })

            if line_id:
                try:
                    from apps.nexus_orders.models import OrderLineItem
                    line = OrderLineItem.objects.get(id=line_id, order=order)
                except OrderLineItem.DoesNotExist:
                    raise serializers.ValidationError({
                        'line_items': f'Order line {line_id} not found on this order.'
                    })

                already_returned = line.returned_quantity or 0
                available = line.quantity - line.cancelled_quantity - already_returned
                if qty_to_return > available:
                    raise serializers.ValidationError({
                        'line_items': (
                            f'Cannot return {qty_to_return} units of {line.sku}. '
                            f'Ordered {line.quantity}, cancelled {line.cancelled_quantity}, '
                            f'already returned {already_returned}, available: {available}.'
                        )
                    })

        refund_amount = data.get('refund_amount_paise')

        if refund_amount is None and data.get('line_items'):
            # Auto-compute refund from line items
            refund_amount = calculate_refund_amount(order, data['line_items'])
            data['refund_amount_paise'] = refund_amount

        if refund_amount is not None and refund_amount > max_refundable:
            raise serializers.ValidationError({
                'error': {
                    'code': 'REFUND_EXCEEDS_AVAILABLE',
                    'message': (
                        f'Requested refund of {refund_amount} paise exceeds the '
                        f'maximum refundable amount of {max_refundable} paise.'
                    ),
                    'max_refundable_paise': max_refundable,
                }
            })

        data['_order'] = order
        return data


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
