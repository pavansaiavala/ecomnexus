from django.contrib import admin

from .models import (
    AutomationFlow,
    Campaign,
    CustomerLoyalty,
    LoyaltyProgram,
    LoyaltyTransaction,
    ReferralCode,
)


@admin.register(LoyaltyProgram)
class LoyaltyProgramAdmin(admin.ModelAdmin):
    list_display = [
        'name', 'points_per_100_rupees', 'redemption_rate_paise_per_point',
        'is_active', 'tenant',
    ]
    list_filter = ['is_active']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(CustomerLoyalty)
class CustomerLoyaltyAdmin(admin.ModelAdmin):
    list_display = [
        'customer', 'program', 'points_balance', 'tier',
        'lifetime_points', 'joined_at',
    ]
    list_filter = ['tier']
    search_fields = ['customer__phone', 'customer__name']
    readonly_fields = ['joined_at', 'tier_achieved_at', 'created_at', 'updated_at']


@admin.register(LoyaltyTransaction)
class LoyaltyTransactionAdmin(admin.ModelAdmin):
    list_display = ['customer', 'type', 'points', 'order_id', 'reference', 'created_at']
    list_filter = ['type']
    search_fields = ['customer__phone', 'reference']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(Campaign)
class CampaignAdmin(admin.ModelAdmin):
    list_display = [
        'name', 'channel', 'status', 'scheduled_at', 'sent_count',
        'open_count', 'conversion_count', 'revenue_attributed_paise', 'tenant',
    ]
    list_filter = ['status', 'channel']
    search_fields = ['name']
    readonly_fields = [
        'sent_at', 'sent_count', 'open_count', 'click_count',
        'conversion_count', 'revenue_attributed_paise',
        'created_at', 'updated_at',
    ]


@admin.register(AutomationFlow)
class AutomationFlowAdmin(admin.ModelAdmin):
    list_display = [
        'name', 'trigger_event', 'is_active',
        'total_triggered', 'total_completed', 'tenant',
    ]
    list_filter = ['trigger_event', 'is_active']
    readonly_fields = ['total_triggered', 'total_completed', 'created_at', 'updated_at']


@admin.register(ReferralCode)
class ReferralCodeAdmin(admin.ModelAdmin):
    list_display = ['code', 'customer', 'uses_count', 'total_reward_paise_given', 'tenant']
    search_fields = ['code', 'customer__phone']
    readonly_fields = ['uses_count', 'total_reward_paise_given', 'created_at', 'updated_at']
