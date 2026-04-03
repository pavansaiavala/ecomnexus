from rest_framework import serializers

from .models import (
    AutomationFlow,
    Campaign,
    CustomerLoyalty,
    LoyaltyProgram,
    LoyaltyTransaction,
    ReferralCode,
)


class LoyaltyProgramSerializer(serializers.ModelSerializer):
    class Meta:
        model = LoyaltyProgram
        fields = [
            'id', 'tenant', 'name', 'points_per_100_rupees',
            'redemption_rate_paise_per_point', 'tiers_json',
            'is_active', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class CustomerLoyaltySerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(source='customer.name', read_only=True)
    customer_phone = serializers.CharField(source='customer.phone', read_only=True)

    class Meta:
        model = CustomerLoyalty
        fields = [
            'id', 'customer', 'customer_name', 'customer_phone',
            'program', 'points_balance', 'tier', 'lifetime_points',
            'joined_at', 'tier_achieved_at', 'created_at',
        ]
        read_only_fields = [
            'id', 'points_balance', 'tier', 'lifetime_points',
            'joined_at', 'tier_achieved_at', 'created_at',
        ]


class LoyaltyTransactionSerializer(serializers.ModelSerializer):
    class Meta:
        model = LoyaltyTransaction
        fields = [
            'id', 'customer', 'points', 'type', 'order_id',
            'reference', 'created_at',
        ]
        read_only_fields = fields


class CampaignSerializer(serializers.ModelSerializer):
    open_rate = serializers.FloatField(read_only=True)
    click_rate = serializers.FloatField(read_only=True)
    conversion_rate = serializers.FloatField(read_only=True)

    class Meta:
        model = Campaign
        fields = [
            'id', 'tenant', 'name', 'target_segment', 'channel',
            'subject', 'message_template', 'status', 'scheduled_at',
            'sent_at', 'sent_count', 'open_count', 'click_count',
            'conversion_count', 'revenue_attributed_paise',
            'open_rate', 'click_rate', 'conversion_rate',
            'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'sent_at', 'sent_count', 'open_count',
            'click_count', 'conversion_count', 'revenue_attributed_paise',
            'created_at', 'updated_at',
        ]


class CampaignListSerializer(serializers.ModelSerializer):
    open_rate = serializers.FloatField(read_only=True)

    class Meta:
        model = Campaign
        fields = [
            'id', 'name', 'channel', 'status', 'scheduled_at',
            'sent_count', 'open_rate', 'conversion_count',
            'revenue_attributed_paise', 'created_at',
        ]


class AutomationFlowSerializer(serializers.ModelSerializer):
    class Meta:
        model = AutomationFlow
        fields = [
            'id', 'tenant', 'name', 'trigger_event', 'steps_json',
            'is_active', 'total_triggered', 'total_completed',
            'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'total_triggered', 'total_completed',
            'created_at', 'updated_at',
        ]


class ReferralCodeSerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(source='customer.name', read_only=True)

    class Meta:
        model = ReferralCode
        fields = [
            'id', 'tenant', 'customer', 'customer_name', 'code',
            'uses_count', 'total_reward_paise_given',
            'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'uses_count', 'total_reward_paise_given',
            'created_at', 'updated_at',
        ]
