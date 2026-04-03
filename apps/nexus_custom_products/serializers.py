from rest_framework import serializers

from .models import DesignApproval, PrintVendor, ProductionJob


class PrintVendorSerializer(serializers.ModelSerializer):
    class Meta:
        model = PrintVendor
        fields = [
            'id', 'tenant', 'name', 'api_type',
            'supported_product_types_json', 'turnaround_days',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class ProductionJobSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductionJob
        fields = [
            'id', 'tenant', 'order_line_item_id', 'status', 'vendor',
            'design_file_url', 'customer_spec_json', 'production_sla_hours',
            'started_at', 'completed_at', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class DesignApprovalSerializer(serializers.ModelSerializer):
    class Meta:
        model = DesignApproval
        fields = [
            'id', 'production_job', 'preview_url',
            'sent_to_customer_at', 'customer_approved_at',
            'changes_requested_json', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']
