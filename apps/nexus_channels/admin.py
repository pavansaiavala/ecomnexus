"""
Django Admin configuration for channel integration models.
"""
from __future__ import annotations

from django.contrib import admin

from apps.nexus_channels.models import (
    ChannelCategoryMapping,
    ChannelConnection,
    ChannelPricingRule,
    ChannelPushLog,
    ChannelSKUMapping,
    ChannelWebhookLog,
    SyncJob,
)


@admin.register(ChannelConnection)
class ChannelConnectionAdmin(admin.ModelAdmin):
    list_display = [
        'channel_code', 'connection_name', 'status',
        'last_sync_at', 'last_webhook_at', 'created_at',
    ]
    list_filter = ['channel_code', 'status', 'created_at']
    search_fields = ['connection_name', 'channel_code']
    readonly_fields = ['health_status', 'last_webhook_at', 'last_sync_at', 'created_at', 'updated_at']
    fieldsets = (
        (None, {'fields': ('channel_code', 'connection_name', 'status')}),
        ('Credentials', {'fields': ('credentials',), 'classes': ('collapse',)}),
        ('Config', {'fields': ('config', 'webhook_secret', 'webhook_endpoint_url')}),
        ('Health', {'fields': ('health_status', 'last_webhook_at', 'last_sync_at')}),
        ('Timestamps', {'fields': ('created_at', 'updated_at')}),
    )


@admin.register(ChannelSKUMapping)
class ChannelSKUMappingAdmin(admin.ModelAdmin):
    list_display = [
        'connection', 'channel_sku', 'nexus_variant_id',
        'channel_listing_id', 'is_active', 'last_inventory_pushed_at',
    ]
    list_filter = ['connection__channel_code', 'is_active', 'last_inventory_pushed_at']
    search_fields = ['channel_sku', 'nexus_variant_id', 'channel_listing_id']
    raw_id_fields = ['connection']


@admin.register(ChannelWebhookLog)
class ChannelWebhookLogAdmin(admin.ModelAdmin):
    list_display = [
        'connection', 'event_type', 'channel_event_id',
        'signature_valid', 'processing_result', 'received_at',
    ]
    list_filter = ['connection__channel_code', 'event_type', 'processing_result', 'signature_valid', 'received_at']
    search_fields = ['channel_event_id', 'event_type']
    readonly_fields = ['received_at', 'processed_at']
    date_hierarchy = 'received_at'


@admin.register(ChannelPushLog)
class ChannelPushLogAdmin(admin.ModelAdmin):
    list_display = [
        'connection', 'push_type', 'entity_id',
        'success', 'response_status', 'attempt_count', 'pushed_at',
    ]
    list_filter = ['connection__channel_code', 'push_type', 'success', 'pushed_at']
    search_fields = ['entity_id', 'error_message']
    readonly_fields = ['pushed_at']
    date_hierarchy = 'pushed_at'


@admin.register(SyncJob)
class SyncJobAdmin(admin.ModelAdmin):
    list_display = [
        'sync_type', 'channel_code', 'status', 'progress_pct',
        'total_entities', 'processed_entities', 'failed_entities',
        'started_at', 'completed_at',
    ]
    list_filter = ['sync_type', 'channel_code', 'status', 'created_at']
    readonly_fields = ['created_at', 'started_at', 'completed_at']
    search_fields = ['entity_ids']
    date_hierarchy = 'created_at'

    def progress_pct(self, obj: SyncJob) -> str:
        return f"{obj.progress_pct}%"
    progress_pct.short_description = 'Progress'


@admin.register(ChannelCategoryMapping)
class ChannelCategoryMappingAdmin(admin.ModelAdmin):
    list_display = [
        'internal_category_name', 'channel_code',
        'channel_category_id', 'channel_category_name', 'is_active',
    ]
    list_filter = ['channel_code', 'is_active']
    search_fields = ['internal_category_name', 'channel_category_id', 'channel_category_name']


@admin.register(ChannelPricingRule)
class ChannelPricingRuleAdmin(admin.ModelAdmin):
    list_display = [
        'channel_code', 'product_id', 'variant_id',
        'commission_rate_pct', 'markup_pct', 'min_price_paise',
        'is_active',
    ]
    list_filter = ['channel_code', 'is_active']
    list_editable = ['commission_rate_pct', 'markup_pct', 'is_active']
