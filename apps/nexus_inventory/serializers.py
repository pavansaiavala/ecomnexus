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
    # Frontend-compatibility alias
    available_quantity = serializers.IntegerField(source='qty_available', read_only=True)

    class Meta:
        model = StockBalance
        fields = [
            'id', 'tenant', 'product', 'product_sku', 'variant',
            'warehouse_id', 'qty_on_hand', 'qty_reserved', 'qty_available',
            'available_quantity',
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
    """
    Accepts two shapes:
      A. Canonical (UUID-based):
         {product_id, variant_id?, warehouse_id, qty_delta, reason}
      B. Operator-friendly (SKU-based, sent by the frontend modal):
         {sku, warehouse, adjustment_type: INCREASE|DECREASE|SET|DAMAGED|LOST,
          quantity, notes}
    Shape B is normalized to shape A in `.validate()`.
    """
    product_id = serializers.UUIDField(required=False, allow_null=True)
    variant_id = serializers.UUIDField(required=False, allow_null=True)
    warehouse_id = serializers.CharField(max_length=100, required=False, default='DEFAULT')
    qty_delta = serializers.IntegerField(required=False)
    reason = serializers.CharField(max_length=500, required=False, default='')

    # Operator-friendly aliases (write-only; translated in .validate)
    sku = serializers.CharField(required=False, allow_blank=True, write_only=True)
    warehouse = serializers.CharField(required=False, allow_blank=True, write_only=True)
    adjustment_type = serializers.ChoiceField(
        required=False,
        choices=['INCREASE', 'DECREASE', 'SET', 'DAMAGED', 'LOST', 'FOUND'],
        write_only=True,
    )
    quantity = serializers.IntegerField(required=False, write_only=True)
    notes = serializers.CharField(
        required=False, allow_blank=True, max_length=500, write_only=True,
    )

    def validate(self, data):
        from apps.nexus_products.models import Product

        # Map friendly warehouse → warehouse_id (either UUID string or code)
        if not data.get('warehouse_id') and data.get('warehouse'):
            data['warehouse_id'] = data['warehouse']

        # Derive product_id from SKU if needed
        if not data.get('product_id') and data.get('sku'):
            tenant = self.context.get('request').nexus_tenant if self.context.get('request') else None
            qs = Product.objects.filter(sku=data['sku'])
            if tenant:
                qs = qs.filter(tenant=tenant)
            product = qs.first()
            if not product:
                raise serializers.ValidationError({
                    'sku': f"No product found with SKU '{data['sku']}' on this tenant.",
                })
            data['product_id'] = product.id

        if not data.get('product_id'):
            raise serializers.ValidationError({
                'product_id': 'Either product_id or sku is required.',
            })

        # Derive qty_delta from adjustment_type + quantity if needed
        if data.get('qty_delta') is None:
            adj_type = data.get('adjustment_type')
            qty = data.get('quantity')
            if adj_type and qty is not None:
                if adj_type == 'INCREASE' or adj_type == 'FOUND':
                    data['qty_delta'] = int(qty)
                elif adj_type in ('DECREASE', 'DAMAGED', 'LOST'):
                    data['qty_delta'] = -int(qty)
                elif adj_type == 'SET':
                    # SET semantics handled by caller (not a delta). Reject
                    # for now — stock_service.adjust_stock is delta-based.
                    raise serializers.ValidationError({
                        'adjustment_type': (
                            "'SET' adjustments are not supported via this endpoint. "
                            "Use cycle-count reconciliation instead."
                        )
                    })

        if data.get('qty_delta') is None:
            raise serializers.ValidationError({
                'qty_delta': 'Either qty_delta or (adjustment_type + quantity) is required.',
            })

        if data['qty_delta'] == 0:
            raise serializers.ValidationError({'qty_delta': 'qty_delta cannot be zero'})

        # Reason fallback
        if not data.get('reason'):
            data['reason'] = data.get('notes') or data.get('adjustment_type') or 'Manual adjustment'

        return data

    def validate_qty_delta(self, value):
        # Allow None here; final check happens in validate()
        return value


class ReorderRuleSerializer(serializers.ModelSerializer):
    """
    Accepts two shapes:
      A. Canonical: {product (UUID), warehouse_id, reorder_point, reorder_qty,
         preferred_vendor_id, lead_time_days, safety_stock_days, is_active}
      B. Operator-friendly (from Inventory modal):
         {sku, reorder_point, reorder_qty, lead_time_days, supplier, is_active}
    Aliases are resolved in `.to_internal_value()` before field validation.
    """
    product_sku = serializers.CharField(source='product.sku', read_only=True)

    # Write-only aliases
    sku = serializers.CharField(required=False, allow_blank=True, write_only=True)
    supplier = serializers.CharField(required=False, allow_null=True, allow_blank=True, write_only=True)

    class Meta:
        model = ReorderRule
        fields = [
            'id', 'tenant', 'product', 'product_sku', 'variant', 'warehouse_id',
            'reorder_point', 'reorder_qty', 'max_stock_level',
            'preferred_vendor_id', 'auto_po_enabled', 'lead_time_days',
            'safety_stock_days', 'is_active', 'last_triggered_at',
            'created_at', 'updated_at',
            'sku', 'supplier',
        ]
        read_only_fields = ['id', 'tenant', 'last_triggered_at', 'created_at', 'updated_at']
        extra_kwargs = {
            'product': {'required': False, 'allow_null': True},
            'warehouse_id': {'required': False, 'default': 'DEFAULT'},
        }

    def to_internal_value(self, data):
        # Alias: `reorder_quantity` → `reorder_qty`
        if isinstance(data, dict) and 'reorder_quantity' in data and 'reorder_qty' not in data:
            data = dict(data)
            data['reorder_qty'] = data.pop('reorder_quantity')
        return super().to_internal_value(data)

    def validate(self, attrs):
        from apps.nexus_products.models import Product

        tenant = None
        req = self.context.get('request') if self.context else None
        if req is not None:
            tenant = getattr(req, 'nexus_tenant', None)

        # Resolve SKU → product FK if product not supplied
        if not attrs.get('product'):
            sku = attrs.pop('sku', None)
            if sku:
                qs = Product.objects.filter(sku=sku)
                if tenant:
                    qs = qs.filter(tenant=tenant)
                product = qs.first()
                if not product:
                    raise serializers.ValidationError({
                        'sku': f"No product found with SKU '{sku}' on this tenant.",
                    })
                attrs['product'] = product

        if not attrs.get('product'):
            raise serializers.ValidationError({
                'product': 'Either product or sku is required.',
            })

        # Drop the transient sku field if still present; model has no `sku`
        attrs.pop('sku', None)
        # Resolve `supplier` string → preferred_vendor_id if Vendor model exists
        supplier_name = attrs.pop('supplier', None)
        if supplier_name and not attrs.get('preferred_vendor_id'):
            try:
                from apps.nexus_vendors.models import Vendor
                vq = Vendor.objects.filter(name__iexact=supplier_name)
                if tenant:
                    vq = vq.filter(tenant=tenant)
                vendor = vq.first()
                if vendor:
                    attrs['preferred_vendor_id'] = vendor.id
            except Exception:
                pass

        return attrs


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
