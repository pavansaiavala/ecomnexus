from rest_framework import serializers

from .models import ClickCollectOrder, POSSale, POSSession


class POSSessionSerializer(serializers.ModelSerializer):
    class Meta:
        model = POSSession
        fields = [
            'id', 'tenant', 'operator', 'store', 'opened_at', 'closed_at',
            'cash_opening_paise', 'cash_closing_paise',
            'sales_total_paise', 'discrepancy_paise',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'opened_at', 'created_at', 'updated_at']


class POSSaleSerializer(serializers.ModelSerializer):
    class Meta:
        model = POSSale
        fields = [
            'id', 'tenant', 'store', 'operator', 'session', 'items_json',
            'subtotal_paise', 'tax_paise', 'total_paise',
            'payment_method', 'receipt_url', 'created_at',
        ]
        read_only_fields = ['id', 'tenant', 'receipt_url', 'created_at']


class ClickCollectOrderSerializer(serializers.ModelSerializer):
    class Meta:
        model = ClickCollectOrder
        fields = [
            'id', 'tenant', 'order_id', 'store', 'ready_at',
            'collected_at', 'collection_otp', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']
