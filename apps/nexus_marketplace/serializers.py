from rest_framework import serializers

from .models import ChannelHealth, ChannelSkuMapping, MarketplaceOrder, MarketplacePnL, MarketplaceSyncLog, PlatformFee


class MarketplaceOrderSerializer(serializers.ModelSerializer):
    class Meta:
        model = MarketplaceOrder
        fields = [
            'id', 'tenant', 'platform', 'external_order_id', 'sku',
            'variant', 'qty', 'selling_price_paise', 'commission_paise',
            'fulfilment_fee_paise', 'storage_fee_paise', 'net_payout_paise',
            'status', 'order_date', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class MarketplaceOrderListSerializer(serializers.ModelSerializer):
    class Meta:
        model = MarketplaceOrder
        fields = [
            'id', 'platform', 'external_order_id', 'sku', 'qty',
            'selling_price_paise', 'net_payout_paise', 'status', 'order_date',
        ]


class PlatformFeeSerializer(serializers.ModelSerializer):
    total_fees_paise = serializers.IntegerField(read_only=True)

    class Meta:
        model = PlatformFee
        fields = [
            'id', 'tenant', 'platform', 'sku', 'date',
            'storage_fee_paise', 'positioning_fee_paise',
            'other_fees_paise', 'total_fees_paise',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class MarketplacePnLSerializer(serializers.ModelSerializer):
    class Meta:
        model = MarketplacePnL
        fields = [
            'id', 'tenant', 'platform', 'sku', 'period', 'period_date',
            'revenue_paise', 'cogs_paise', 'commission_paise',
            'fulfilment_fee_paise', 'storage_fee_paise',
            'inbound_cost_paise', 'return_cost_paise',
            'true_margin_paise', 'true_margin_pct',
            'created_at', 'updated_at',
        ]
        read_only_fields = fields


class ChannelSkuMappingSerializer(serializers.ModelSerializer):
    class Meta:
        model = ChannelSkuMapping
        fields = [
            'id', 'tenant', 'product', 'variant', 'platform',
            'platform_listing_id', 'platform_sku', 'is_active',
            'last_synced_at', 'sync_enabled', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class ChannelHealthSerializer(serializers.ModelSerializer):
    class Meta:
        model = ChannelHealth
        fields = [
            'id', 'tenant', 'platform', 'status', 'last_checked_at',
            'response_ms', 'error_message', 'consecutive_failures',
            'created_at', 'updated_at',
        ]
        read_only_fields = fields


class MarketplaceSyncLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = MarketplaceSyncLog
        fields = [
            'id', 'tenant', 'platform', 'direction', 'status',
            'started_at', 'completed_at',
            'total_items', 'success_count', 'error_count', 'error_details',
            'triggered_by', 'created_at', 'updated_at',
        ]
        read_only_fields = fields
