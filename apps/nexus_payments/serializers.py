from rest_framework import serializers

from .models import CODRemittance, Payment, PaymentLink, Refund


class PaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = [
            'id', 'tenant', 'order_id', 'amount_paise', 'currency',
            'method', 'gateway', 'gateway_ref', 'status',
            'captured_at', 'webhook_payload', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'status', 'captured_at',
            'webhook_payload', 'created_at', 'updated_at',
        ]


class RefundSerializer(serializers.ModelSerializer):
    class Meta:
        model = Refund
        fields = [
            'id', 'tenant', 'payment', 'amount_paise', 'reason',
            'gateway_ref', 'status', 'initiated_at', 'completed_at',
            'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'gateway_ref', 'status',
            'initiated_at', 'completed_at', 'created_at', 'updated_at',
        ]


class PaymentLinkSerializer(serializers.ModelSerializer):
    class Meta:
        model = PaymentLink
        fields = [
            'id', 'tenant', 'order_id', 'url', 'amount_paise',
            'gateway', 'expires_at', 'paid_at', 'reminder_sent_at',
            'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'paid_at', 'reminder_sent_at',
            'created_at', 'updated_at',
        ]


class CODRemittanceSerializer(serializers.ModelSerializer):
    class Meta:
        model = CODRemittance
        fields = [
            'id', 'tenant', 'carrier', 'awb', 'order_id',
            'expected_paise', 'received_paise', 'remittance_date',
            'remittance_ref', 'status', 'discrepancy_paise',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']
