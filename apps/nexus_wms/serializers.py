from rest_framework import serializers

from .models import (
    BinLocation, CycleCount, PickTask, WarehouseZone,
    Warehouse, PackingStation, PutawayTask, OperatorShift,
)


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
            'status', 'started_at', 'completed_at',
            # Phase 6 fields
            'wave_id', 'task_type', 'pick_priority', 'packing_station',
            'pick_list', 'items_picked', 'total_items', 'short_picks',
            'scan_errors', 'weight_actual_g', 'weight_expected_g',
            'weight_check_passed', 'label_printed',
            'created_at', 'updated_at',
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


# ── Phase 6 Serializers ───────────────────────────────────────────────────


class WarehouseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Warehouse
        fields = [
            'id', 'tenant', 'code', 'name', 'lat', 'lng',
            'address', 'is_active', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class PackingStationSerializer(serializers.ModelSerializer):
    class Meta:
        model = PackingStation
        fields = [
            'id', 'tenant', 'warehouse', 'code', 'name',
            'capacity_per_hour', 'is_active', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class PutawayTaskSerializer(serializers.ModelSerializer):
    class Meta:
        model = PutawayTask
        fields = [
            'id', 'tenant', 'warehouse', 'receipt_id', 'sku',
            'quantity_received', 'quantity_putaway', 'operator',
            'bin_location', 'status', 'started_at', 'completed_at',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class OperatorShiftSerializer(serializers.ModelSerializer):
    class Meta:
        model = OperatorShift
        fields = [
            'id', 'tenant', 'warehouse', 'packing_station', 'operator',
            'shift_type', 'shift_date', 'planned_hours', 'actual_hours',
            'items_processed', 'breaks_taken', 'check_in_at', 'check_out_at',
            'notes', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']
