from rest_framework import serializers

from .models import ExpiryBatch, WarrantyClaim, WarrantyRecord


class WarrantyRecordSerializer(serializers.ModelSerializer):
    class Meta:
        model = WarrantyRecord
        fields = [
            'id', 'tenant', 'order_line_item_id', 'customer', 'product',
            'serial_number', 'warranty_months', 'start_date', 'expiry_date',
            'is_active', 'claim_count', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'claim_count', 'created_at', 'updated_at']


class WarrantyClaimSerializer(serializers.ModelSerializer):
    class Meta:
        model = WarrantyClaim
        fields = [
            'id', 'tenant', 'warranty', 'customer', 'issue_description',
            'images_json', 'status', 'resolution_notes', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class ExpiryBatchSerializer(serializers.ModelSerializer):
    class Meta:
        model = ExpiryBatch
        fields = [
            'id', 'tenant', 'product', 'variant', 'batch_number',
            'manufacture_date', 'expiry_date', 'quantity_remaining',
            'location', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']
