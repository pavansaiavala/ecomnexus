from rest_framework import serializers

from apps.nexus_logistics.models import (
    NDR,
    Carrier,
    CarrierRoutingRule,
    Manifest,
    RateCard,
    Shipment,
    ShipmentEvent,
)


class CarrierSerializer(serializers.ModelSerializer):
    class Meta:
        model = Carrier
        fields = [
            'id', 'code', 'name', 'display_name', 'is_active', 'is_default',
            'api_type', 'supports_cod', 'supports_prepaid', 'supports_reverse',
            'serviceable_pincodes', 'unserviceable_pincodes',
            'ndr_max_attempts', 'ndr_auto_retry',
            'tracking_url_template',
            'base_rate_paise', 'weight_rate_per_500g_paise', 'cod_charge_paise',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class CarrierListSerializer(serializers.ModelSerializer):
    """Lightweight serializer for list views."""
    class Meta:
        model = Carrier
        fields = ['id', 'code', 'display_name', 'is_active', 'is_default']


class ShipmentEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = ShipmentEvent
        fields = [
            'id', 'event_type', 'event_code', 'event_description',
            'location', 'city', 'state', 'pincode',
            'event_timestamp', 'synced_at',
        ]


class ShipmentSerializer(serializers.ModelSerializer):
    events = ShipmentEventSerializer(many=True, read_only=True)
    carrier_name = serializers.CharField(source='carrier.display_name', read_only=True)
    tracking_url = serializers.SerializerMethodField()

    class Meta:
        model = Shipment
        fields = [
            'id', 'order', 'carrier', 'carrier_name',
            'awb', 'awb_barcode_data', 'tracking_url',
            'shipment_type', 'status', 'previous_status',
            'weight_declared_g', 'weight_billed_g', 'weight_volumetric_g',
            'dimensions_cm', 'item_count', 'item_skus_json',
            'shipping_cost_estimated_paise', 'shipping_cost_billed_paise',
            'cod_charge_paise', 'label_url', 'manifest_url',
            'label_generated_at', 'pickup_scheduled_at', 'picked_up_at',
            'delivered_at', 'rto_delivered_at',
            'pod_received', 'pod_url', 'pod_signature_url', 'pod_recipient_name',
            'events', 'created_at', 'updated_at',
        ]
        read_only_fields = ['awb', 'status', 'label_generated_at']

    def get_tracking_url(self, obj):
        if obj.awb and obj.carrier:
            return obj.carrier.get_tracking_url(obj.awb)
        return None


class ShipmentCreateSerializer(serializers.Serializer):
    """Serializer for creating shipments."""
    order_id = serializers.UUIDField()
    carrier_id = serializers.UUIDField(required=False)
    weight_declared_g = serializers.IntegerField(default=0)
    dimensions_cm = serializers.JSONField(default=dict)
    force_carrier_code = serializers.CharField(required=False, allow_blank=True)


class ManifestSerializer(serializers.ModelSerializer):
    carrier_name = serializers.CharField(source='carrier.display_name', read_only=True)
    shipment_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Manifest
        fields = [
            'id', 'carrier', 'carrier_name', 'manifest_number', 'status',
            'shipment_count', 'total_cod_value_paise', 'total_weight_declared_g',
            'pickup_date', 'pickup_address', 'pickup_reference',
            'manifest_pdf_url', 'printed_at', 'closed_at', 'picked_up_at',
            'created_at',
        ]


class ManifestDetailSerializer(ManifestSerializer):
    shipments = ShipmentSerializer(many=True, read_only=True)

    class Meta(ManifestSerializer.Meta):
        fields = ManifestSerializer.Meta.fields + ['shipments']


class ManifestCreateSerializer(serializers.Serializer):
    carrier_id = serializers.UUIDField()
    shipment_ids = serializers.ListField(child=serializers.UUIDField())
    pickup_date = serializers.DateField(required=False)
    pickup_address = serializers.JSONField(required=False)


class NDRLiteSerializer(serializers.ModelSerializer):
    """Lightweight NDR serializer for list views."""
    awb = serializers.CharField(source='shipment.awb', read_only=True)
    order_number = serializers.CharField(source='shipment.order.order_number', read_only=True)

    class Meta:
        model = NDR
        fields = [
            'id', 'awb', 'order_number', 'attempt_number',
            'status', 'reason', 'ai_verdict', 'ai_confidence',
            'created_at',
        ]


class NDRSerializer(serializers.ModelSerializer):
    shipment = ShipmentSerializer(read_only=True)
    resolved_by_name = serializers.SerializerMethodField()

    class Meta:
        model = NDR
        fields = [
            'id', 'shipment', 'attempt_number',
            'status', 'reason', 'reason_description', 'customer_response',
            'ai_verdict', 'ai_confidence', 'ai_reasoning',
            'ai_recommended_action', 'ai_flags_json',
            'operator_action', 'operator_notes', 'resolved_by_name',
            'reattempt_date', 'reattempt_timeslot',
            'reported_at', 'resolved_at', 'created_at',
        ]

    def get_resolved_by_name(self, obj):
        if obj.resolved_by:
            return obj.resolved_by.full_name or obj.resolved_by.email
        return None


class NDRActionSerializer(serializers.Serializer):
    """Serializer for NDR actions."""
    action = serializers.ChoiceField(choices=[
        ('schedule_reattempt', 'Schedule Reattempt'),
        ('convert_to_rto', 'Convert to RTO'),
        ('resolve', 'Mark Resolved'),
    ])
    notes = serializers.CharField(required=False, allow_blank=True)
    reattempt_date = serializers.DateField(required=False)
    reattempt_timeslot = serializers.CharField(required=False, allow_blank=True)


class CarrierRoutingRuleSerializer(serializers.ModelSerializer):
    carrier_name = serializers.CharField(source='carrier.name', read_only=True)

    class Meta:
        model = CarrierRoutingRule
        fields = [
            'id', 'name', 'priority', 'is_active',
            'carrier', 'carrier_name',
            'conditions_json', 'condition_operator',
            'force_carrier', 'service_type',
            'created_at', 'updated_at',
        ]


class LabelGenerateSerializer(serializers.Serializer):
    """Serializer for generating labels."""
    shipment_id = serializers.UUIDField()


class TrackingWebhookSerializer(serializers.Serializer):
    """Serializer for receiving carrier webhooks."""
    carrier_code = serializers.CharField()
    payload = serializers.JSONField()


class ServiceabilityCheckSerializer(serializers.Serializer):
    """Serializer for serviceability check."""
    pincode = serializers.CharField(max_length=10)
    cod = serializers.BooleanField(default=False)
    weight_g = serializers.IntegerField(default=0)


class ServiceabilityResponseSerializer(serializers.Serializer):
    """Serializer for serviceability response."""
    carrier_id = serializers.UUIDField()
    carrier_code = serializers.CharField()
    carrier_name = serializers.CharField()
    serviceable = serializers.BooleanField()
    cod_available = serializers.BooleanField()
    estimated_delivery_days = serializers.IntegerField()
    estimated_cost_paise = serializers.IntegerField()


class RateCardSerializer(serializers.ModelSerializer):
    carrier_name = serializers.CharField(source='carrier.name', read_only=True)

    class Meta:
        model = RateCard
        fields = [
            'id', 'carrier', 'carrier_name', 'zone', 'service_type',
            'max_weight_g', 'base_rate_paise', 'additional_per_500g_paise',
            'cod_charge_paise', 'fuel_surcharge_pct', 'is_active',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']
