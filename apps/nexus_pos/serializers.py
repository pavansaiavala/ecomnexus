from rest_framework import serializers

from .models import ClickCollectOrder, POSSale, POSSession


class POSSessionSerializer(serializers.ModelSerializer):
    terminal_name = serializers.CharField(source='store', required=True)
    cashier_name = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()
    opening_float = serializers.SerializerMethodField()
    closing_float = serializers.SerializerMethodField()
    total_sales = serializers.IntegerField(source='sales_total_paise', read_only=True)
    transaction_count = serializers.SerializerMethodField()

    class Meta:
        model = POSSession
        fields = [
            'id', 'tenant', 'operator', 'terminal_name', 'cashier_name',
            'status', 'opened_at', 'closed_at',
            'cash_opening_paise', 'cash_closing_paise', 'opening_float', 'closing_float',
            'sales_total_paise', 'total_sales', 'transaction_count', 'discrepancy_paise',
            'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'operator', 'opened_at', 'created_at', 'updated_at',
            'sales_total_paise', 'discrepancy_paise',
        ]

    def get_cashier_name(self, obj):
        if obj.operator_id:
            u = obj.operator
            full = f"{u.first_name} {u.last_name}".strip()
            return full or u.email
        return ''

    def get_status(self, obj):
        return 'CLOSED' if obj.closed_at else 'OPEN'

    def get_opening_float(self, obj):
        return obj.cash_opening_paise

    def get_closing_float(self, obj):
        return obj.cash_closing_paise

    def get_transaction_count(self, obj):
        return obj.sales.count() if hasattr(obj, 'sales') else 0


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
