from django.contrib import admin

from .models import AbandonedCart, BridgeEvent, BridgeInstallation, TrackingEvent


@admin.register(BridgeInstallation)
class BridgeInstallationAdmin(admin.ModelAdmin):
    list_display = ('platform', 'site_url', 'tenant', 'status',
                    'last_heartbeat_at', 'installed_at')
    list_filter = ('platform', 'status')
    search_fields = ('site_url', 'public_tracking_key')
    readonly_fields = ('access_token', 'bridge_secret', 'webhook_secret',
                       'public_tracking_key', 'installed_at', 'uninstalled_at',
                       'last_heartbeat_at')


@admin.register(BridgeEvent)
class BridgeEventAdmin(admin.ModelAdmin):
    list_display = ('event_type', 'bridge', 'processing_result',
                    'external_event_id', 'received_at')
    list_filter = ('event_type', 'processing_result')
    search_fields = ('external_event_id',)
    readonly_fields = ('raw_payload', 'received_at', 'processed_at')
    date_hierarchy = 'received_at'


@admin.register(TrackingEvent)
class TrackingEventAdmin(admin.ModelAdmin):
    list_display = ('event_name', 'visitor_id', 'bridge', 'received_at')
    list_filter = ('event_name',)
    search_fields = ('visitor_id', 'session_id')
    date_hierarchy = 'received_at'


@admin.register(AbandonedCart)
class AbandonedCartAdmin(admin.ModelAdmin):
    list_display = ('visitor_id', 'customer_email', 'subtotal_paise',
                    'last_activity_at', 'recovered_at')
    list_filter = ('bridge',)
    search_fields = ('visitor_id', 'customer_email')
    date_hierarchy = 'last_activity_at'
