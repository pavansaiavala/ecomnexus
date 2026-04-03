from rest_framework import serializers

from .models import BinLocation, CycleCount, PickTask, WarehouseZone


class WarehouseZoneSerializer(serializers.ModelSerializer):
    class Meta:
        model = WarehouseZone
        fields = [
            'id', 'tenant', 'warehouse', 'name', 'zone_type',
            'is_active', 'temperature_controlled', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class BinLocationSerializer(serializers.ModelSerializer):
    class Meta:
        model = BinLocation
        fields = [
            'id', 'zone', 'code', 'row', 'shelf', 'position',
            'max_capacity_units', 'current_sku_count', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class PickTaskSerializer(serializers.ModelSerializer):
    class Meta:
        model = PickTask
        fields = [
            'id', 'tenant', 'order_id', 'operator', 'bin_locations_json',
            'status', 'started_at', 'completed_at', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class CycleCountSerializer(serializers.ModelSerializer):
    class Meta:
        model = CycleCount
        fields = [
            'id', 'tenant', 'warehouse', 'initiated_by', 'status',
            'discrepancies_json', 'completed_at', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']
