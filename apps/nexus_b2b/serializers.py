from rest_framework import serializers

from .models import B2BAccount, B2BApprovalRecord, B2BPriceTier, B2BPurchaseOrder


class B2BApprovalRecordSerializer(serializers.ModelSerializer):
    """Serializer for B2B order approval records."""
    order_number = serializers.CharField(source='order.order_number', read_only=True)
    decided_by_email = serializers.CharField(source='decided_by.email', read_only=True)

    class Meta:
        model = B2BApprovalRecord
        fields = [
            'id', 'tenant', 'order', 'order_number', 'b2b_account',
            'required_role', 'decision', 'decided_by', 'decided_by_email',
            'decided_at', 'rejection_reason', 'order_value_paise',
            'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'order_number', 'decided_by_email',
            'decided_at', 'created_at', 'updated_at',
        ]


class B2BAccountSerializer(serializers.ModelSerializer):
    available_credit_paise = serializers.IntegerField(read_only=True)

    class Meta:
        model = B2BAccount
        fields = [
            'id', 'tenant', 'customer', 'company_name', 'gstin',
            'credit_limit_paise', 'payment_terms', 'account_manager',
            'outstanding_paise', 'available_credit_paise',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'outstanding_paise', 'created_at', 'updated_at']


class B2BPurchaseOrderSerializer(serializers.ModelSerializer):
    class Meta:
        model = B2BPurchaseOrder
        fields = [
            'id', 'tenant', 'b2b_account', 'po_number', 'items_json',
            'total_paise', 'status', 'credit_check_passed',
            'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'credit_check_passed', 'created_at', 'updated_at',
        ]


class B2BPriceTierSerializer(serializers.ModelSerializer):
    class Meta:
        model = B2BPriceTier
        fields = [
            'id', 'tenant', 'product', 'b2b_account',
            'min_quantity', 'price_paise', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']
