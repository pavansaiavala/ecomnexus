from rest_framework import serializers

from .models import BridgeAgent, HardwareDevice, PrintJob


class HardwareDeviceSerializer(serializers.ModelSerializer):
    class Meta:
        model = HardwareDevice
        fields = [
            'id', 'tenant', 'name', 'device_type', 'connection_type',
            'identifier', 'store', 'is_active', 'last_seen_at',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'last_seen_at', 'created_at', 'updated_at']


class PrintJobSerializer(serializers.ModelSerializer):
    class Meta:
        model = PrintJob
        fields = [
            'id', 'tenant', 'device', 'job_type', 'payload',
            'status', 'error_msg', 'sent_at', 'printed_at',
            'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'status', 'error_msg',
            'sent_at', 'printed_at', 'created_at', 'updated_at',
        ]


class BridgeAgentSerializer(serializers.ModelSerializer):
    class Meta:
        model = BridgeAgent
        fields = [
            'id', 'tenant', 'hostname', 'ip_address', 'store',
            'version', 'is_online', 'last_heartbeat_at',
            'websocket_port', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'is_online', 'last_heartbeat_at',
            'created_at', 'updated_at',
        ]
