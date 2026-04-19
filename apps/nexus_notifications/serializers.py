from rest_framework import serializers

from apps.nexus_core.utils.sanitizer import sanitize_rich

from .models import NotificationLog, NotificationPreference, NotificationTemplate


class NotificationTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationTemplate
        fields = [
            'id', 'tenant', 'event_type', 'channel', 'subject',
            'body_template', 'variables_json', 'is_active',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']

    def validate_body_template(self, value):
        return sanitize_rich(value)


class NotificationLogSerializer(serializers.ModelSerializer):
    template_event = serializers.CharField(
        source='template.event_type', read_only=True, default=None
    )

    class Meta:
        model = NotificationLog
        fields = [
            'id', 'tenant', 'recipient_phone', 'recipient_email',
            'template', 'template_event', 'channel', 'status',
            'provider', 'error_msg', 'sent_at', 'created_at',
        ]
        read_only_fields = fields


class NotificationPreferenceSerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationPreference
        fields = [
            'id', 'tenant', 'customer', 'channel', 'event_type',
            'is_enabled', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']
