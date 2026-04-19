"""
nexus_promotions/serializers.py
Serializers for Coupon CRUD and coupon validation endpoints.
"""

from rest_framework import serializers

from .models import Coupon, CouponRedemption


class CouponSerializer(serializers.ModelSerializer):
    times_used = serializers.IntegerField(read_only=True)
    redemption_count = serializers.SerializerMethodField()

    class Meta:
        model = Coupon
        fields = [
            'id',
            'code',
            'name',
            'coupon_type',
            'value',
            'min_order_value_paise',
            'max_discount_paise',
            'valid_from',
            'valid_until',
            'max_uses_total',
            'max_uses_per_customer',
            'times_used',
            'redemption_count',
            'applicable_products',
            'applicable_categories',
            'applicable_channels',
            'applicable_customer_tiers',
            'new_customers_only',
            'stackable',
            'priority',
            'is_active',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'id',
            'times_used',
            'redemption_count',
            'created_at',
            'updated_at',
        ]

    def get_redemption_count(self, obj):
        return obj.redemptions.count()

    def validate_code(self, value):
        return value.upper()

    def validate_value(self, value):
        if value <= 0:
            raise serializers.ValidationError('Coupon value must be greater than 0.')
        return value

    def validate(self, data):
        if data.get('valid_from') and data.get('valid_until'):
            if data['valid_from'] >= data['valid_until']:
                raise serializers.ValidationError(
                    'valid_from must be before valid_until.'
                )
        coupon_type = data.get('coupon_type')
        value = data.get('value')
        if coupon_type == 'PERCENTAGE' and value and value > 100:
            raise serializers.ValidationError(
                {'value': 'Percentage value cannot exceed 100.'}
            )
        return data


class CouponListSerializer(serializers.ModelSerializer):
    """Compact serializer for listing coupons."""

    class Meta:
        model = Coupon
        fields = [
            'id', 'code', 'name', 'coupon_type', 'value',
            'valid_from', 'valid_until', 'times_used',
            'max_uses_total', 'is_active',
        ]


class CouponRedemptionSerializer(serializers.ModelSerializer):
    coupon_code = serializers.CharField(source='coupon.code', read_only=True)
    customer_name = serializers.CharField(source='customer.name', read_only=True)
    order_number = serializers.CharField(source='order.order_number', read_only=True)
    discount_applied_rupees = serializers.SerializerMethodField()

    class Meta:
        model = CouponRedemption
        fields = [
            'id',
            'coupon',
            'coupon_code',
            'customer',
            'customer_name',
            'order',
            'order_number',
            'discount_applied_paise',
            'discount_applied_rupees',
            'redeemed_at',
            'created_at',
        ]
        read_only_fields = fields

    def get_discount_applied_rupees(self, obj):
        return obj.discount_applied_paise / 100


class CouponValidateSerializer(serializers.Serializer):
    """Input serializer for GET /api/promotions/validate/?code=X"""

    code = serializers.CharField(max_length=50)
    cart_subtotal_paise = serializers.IntegerField(min_value=0)
    shipping_paise = serializers.IntegerField(min_value=0, default=0)
    channel = serializers.CharField(max_length=30, required=False, allow_blank=True)
    customer_tier = serializers.CharField(max_length=30, required=False, allow_blank=True)
    product_ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False,
        default=list,
    )
    category_ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False,
        default=list,
    )


class CouponValidateResponseSerializer(serializers.Serializer):
    """Output serializer for validation endpoint."""
    valid = serializers.BooleanField()
    coupon_code = serializers.CharField()
    discount_paise = serializers.IntegerField()
    shipping_discount_paise = serializers.IntegerField()
    reason = serializers.CharField()
