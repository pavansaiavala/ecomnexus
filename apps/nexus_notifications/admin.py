from django.contrib import admin

from .models import NotificationLog, NotificationPreference, NotificationTemplate


@admin.register(NotificationTemplate)
class NotificationTemplateAdmin(admin.ModelAdmin):
    list_display = ['event_type', 'channel', 'subject', 'is_active', 'tenant']
    list_filter = ['channel', 'is_active']
    search_fields = ['event_type', 'subject']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(NotificationLog)
class NotificationLogAdmin(admin.ModelAdmin):
    list_display = [
        'recipient_phone', 'recipient_email', 'channel',
        'status', 'provider', 'sent_at',
    ]
    list_filter = ['channel', 'status', 'provider']
    search_fields = ['recipient_phone', 'recipient_email']
    readonly_fields = ['sent_at', 'created_at', 'updated_at']

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(NotificationPreference)
class NotificationPreferenceAdmin(admin.ModelAdmin):
    list_display = ['customer', 'channel', 'event_type', 'is_enabled']
    list_filter = ['channel', 'is_enabled']
    search_fields = ['customer__phone', 'event_type']
    readonly_fields = ['created_at', 'updated_at']
