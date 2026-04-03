from rest_framework import serializers

from .models import (
    InventoryTransaction,
    PlatformInventory,
    PlatformThreshold,
    StockBucket,
    TransferOrder,
)


class StockBucketSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    variant_sku = serializers.CharField(source='variant.sku', read_only=True, default=None)

    class Meta:
        model = StockBucket
        fields = [
            'id', 'tenant', 'product', 'product_sku', 'variant',
            'variant_sku', 'warehouse', 'bucket_type', 'quantity',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class PlatformInventorySerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)

    class Meta:
        model = PlatformInventory
        fields = [
            'id', 'tenant', 'product', 'product_sku', 'variant',
            'platform', 'confirmed_qty', 'in_transit_qty',
            'reorder_point', 'safety_stock', 'min_transfer_qty',
            'max_stock', 'sales_velocity_7d', 'sales_velocity_30d',
            'days_of_supply', 'last_synced_at', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class InventoryTransactionSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)

    class Meta:
        model = InventoryTransaction
        fields = [
            'id', 'tenant', 'product', 'product_sku', 'variant',
            'from_bucket', 'to_bucket', 'quantity', 'reason',
            'reference_type', 'reference_id', 'created_by',
            'created_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_by', 'created_at']


class TransferOrderSerializer(serializers.ModelSerializer):
    class Meta:
        model = TransferOrder
        fields = [
            'id', 'tenant', 'from_warehouse', 'to_platform',
            'sku_list_json', 'qty_sent', 'qty_confirmed', 'status',
            'carrier_awb', 'discrepancy_qty', 'claim_ticket',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class PlatformThresholdSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)

    class Meta:
        model = PlatformThreshold
        fields = [
            'id', 'tenant', 'product', 'product_sku', 'platform',
            'reorder_point', 'min_transfer_qty', 'max_stock',
            'safety_stock', 'lead_time_days', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']
