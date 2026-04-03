from rest_framework import serializers

from .models import ERPMapping, ERPSyncLog


class ERPSyncLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = ERPSyncLog
        fields = [
            'id', 'tenant', 'direction', 'entity_type', 'nexus_id',
            'erp_doctype', 'erp_name', 'status', 'error_msg',
            'synced_at', 'created_at', 'updated_at',
        ]
        read_only_fields = fields


class ERPMappingSerializer(serializers.ModelSerializer):
    class Meta:
        model = ERPMapping
        fields = [
            'id', 'tenant', 'nexus_model', 'nexus_id',
            'erp_doctype', 'erp_name', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']
