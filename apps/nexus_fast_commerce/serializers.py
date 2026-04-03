from rest_framework import serializers

from .models import DarkStore, DarkStoreInventory, DeliverySlot, HyperlocalZone


class HyperlocalZoneSerializer(serializers.ModelSerializer):
    class Meta:
        model = HyperlocalZone
        fields = [
            'id', 'tenant', 'name', 'dark_store', 'pincodes',
            'radius_km', 'is_active', 'max_delivery_minutes',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class DeliverySlotSerializer(serializers.ModelSerializer):
    available_slots = serializers.IntegerField(read_only=True)
    is_full = serializers.BooleanField(read_only=True)

    class Meta:
        model = DeliverySlot
        fields = [
            'id', 'zone', 'date', 'start_time', 'end_time',
            'max_orders', 'booked_count', 'available_slots',
            'is_full', 'is_active', 'created_at',
        ]
        read_only_fields = ['id', 'booked_count', 'created_at']


class DarkStoreSerializer(serializers.ModelSerializer):
    class Meta:
        model = DarkStore
        fields = [
            'id', 'tenant', 'name', 'code', 'address', 'city',
            'pincode', 'latitude', 'longitude', 'is_active',
            'operating_hours_json', 'max_concurrent_orders',
            'current_order_count', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'current_order_count', 'created_at', 'updated_at']


class DarkStoreInventorySerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)

    class Meta:
        model = DarkStoreInventory
        fields = [
            'id', 'dark_store', 'product', 'product_sku', 'variant',
            'quantity', 'reorder_point', 'max_stock', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']
