from django.contrib import admin
from .models import ChannelConnection, ChannelSKUMapping, ChannelWebhookLog, ChannelPushLog


@admin.register(ChannelConnection)
class ChannelConnectionAdmin(admin.ModelAdmin):
    list_display = ('channel_code', 'connection_name', 'tenant', 'status', 'last_sync_at')
    list_filter = ('channel_code', 'status')
    search_fields = ('connection_name',)


@admin.register(ChannelSKUMapping)
class ChannelSKUMappingAdmin(admin.ModelAdmin):
    list_display = ('channel_sku', 'nexus_variant_id', 'connection', 'is_active')
    list_filter = ('is_active',)
    search_fields = ('channel_sku',)


@admin.register(ChannelWebhookLog)
class ChannelWebhookLogAdmin(admin.ModelAdmin):
    list_display = ('event_type', 'connection', 'processing_result', 'received_at')
    list_filter = ('processing_result', 'event_type')
    date_hierarchy = 'received_at'
    readonly_fields = ('payload',)


@admin.register(ChannelPushLog)
class ChannelPushLogAdmin(admin.ModelAdmin):
    list_display = ('push_type', 'connection', 'success', 'pushed_at')
    list_filter = ('push_type', 'success')
    date_hierarchy = 'pushed_at'
