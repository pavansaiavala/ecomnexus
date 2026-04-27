from rest_framework import serializers

from .models import IntegrationConfig, IntegrationLog


class IntegrationConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = IntegrationConfig
        fields = '__all__'
        read_only_fields = ('id', 'tenant', 'created_at', 'updated_at')


class IntegrationLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = IntegrationLog
        fields = '__all__'
        read_only_fields = (
            'id', 'tenant', 'created_by', 'created_at', 'updated_at',
            'integration_type', 'direction', 'event', 'payload', 'response',
            'status', 'error', 'duration_ms', 'is_deleted', 'deleted_at',
        )
