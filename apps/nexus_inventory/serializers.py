from rest_framework import serializers

from .models import (
    ChannelInventoryRule,
    InventoryTransaction,
    PlatformInventory,
    PlatformThreshold,
    ReorderRule,
    StockBalance,
    StockBucket,
    StockLedger,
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


# ─────────────────────────────────────────────────────────────────────────────
# PHASE 4: New Inventory Schema Serializers
# ─────────────────────────────────────────────────────────────────────────────


class StockBalanceSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    qty_available = serializers.IntegerField(read_only=True)

    class Meta:
        model = StockBalance
        fields = [
            'id', 'tenant', 'product', 'product_sku', 'variant',
            'warehouse_id', 'qty_on_hand', 'qty_reserved', 'qty_available',
            'qty_incoming', 'qty_quarantine', 'updated_at',
        ]
        read_only_fields = fields


class StockLedgerSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)

    class Meta:
        model = StockLedger
        fields = [
            'id', 'tenant', 'product', 'product_sku', 'variant',
            'warehouse_id', 'movement_type', 'qty_delta', 'balance_after',
            'reference_type', 'reference_id', 'notes', 'created_by', 'created_at',
        ]
        read_only_fields = fields


class StockAdjustmentSerializer(serializers.Serializer):
    product_id = serializers.UUIDField()
    variant_id = serializers.UUIDField(required=False, allow_null=True)
    warehouse_id = serializers.CharField(max_length=100, default='DEFAULT')
    qty_delta = serializers.IntegerField()
    reason = serializers.CharField(max_length=500)

    def validate_qty_delta(self, value):
        if value == 0:
            raise serializers.ValidationError('qty_delta cannot be zero')
        return value


class ReorderRuleSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)

    class Meta:
        model = ReorderRule
        fields = [
            'id', 'tenant', 'product', 'product_sku', 'variant', 'warehouse_id',
            'reorder_point', 'reorder_qty', 'max_stock_level',
            'preferred_vendor_id', 'auto_po_enabled', 'lead_time_days',
            'safety_stock_days', 'is_active', 'last_triggered_at',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'last_triggered_at', 'created_at', 'updated_at']


class ChannelInventoryRuleSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)

    class Meta:
        model = ChannelInventoryRule
        fields = [
            'id', 'tenant', 'product', 'product_sku', 'variant', 'channel',
            'inventory_buffer', 'max_qty_push', 'price_sync_enabled',
            'commission_rate', 'tax_code', 'is_active',
            'last_pushed_qty', 'last_pushed_at', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'last_pushed_qty', 'last_pushed_at',
            'created_at', 'updated_at',
        ]
