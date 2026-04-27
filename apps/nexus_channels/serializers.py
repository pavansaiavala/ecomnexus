"""
DRF serializers for channel integration API.
"""
from __future__ import annotations

from rest_framework import serializers

from apps.nexus_channels.models import (
    CHANNEL_CODES,
    CONNECTION_STATUS,
    ChannelConnection,
    ChannelPricingRule,
    ChannelPushLog,
    ChannelSKUMapping,
    ChannelWebhookLog,
    SyncJob,
)
from apps.nexus_channels.services.credentials import decrypt_credentials, encrypt_credentials


class ChannelConnectionSerializer(serializers.ModelSerializer):
    """Serializer for ChannelConnection with encrypted credential handling."""

    credentials_plain = serializers.JSONField(
        write_only=True,
        required=False,
        help_text="Credentials to encrypt (write-only)",
    )
    credentials_decrypted = serializers.SerializerMethodField(read_only=True)
    health_summary = serializers.SerializerMethodField()

    class Meta:
        model = ChannelConnection
        fields = [
            'id', 'channel_code', 'connection_name', 'credentials_plain',
            'credentials_decrypted', 'config', 'webhook_secret',
            'webhook_endpoint_url', 'status', 'health_status', 'health_summary',
            'last_webhook_at', 'last_sync_at', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'credentials_decrypted', 'health_summary', 'created_at', 'updated_at']

    def get_credentials_decrypted(self, obj: ChannelConnection) -> dict:
        return decrypt_credentials(obj.credentials)

    def get_health_summary(self, obj: ChannelConnection) -> dict:
        hs = obj.health_status or {}
        return {
            'status': 'healthy' if hs.get('healthy') else 'unhealthy',
            'last_check': hs.get('checked_at'),
            'latency_ms': hs.get('latency_ms'),
        }

    def create(self, validated_data):
        plain_creds = validated_data.pop('credentials_plain', {})
        if plain_creds:
            validated_data['credentials'] = encrypt_credentials(plain_creds)
        return super().create(validated_data)

    def update(self, instance, validated_data):
        plain_creds = validated_data.pop('credentials_plain', None)
        if plain_creds is not None:
            validated_data['credentials'] = encrypt_credentials(plain_creds)
        return super().update(instance, validated_data)


class ChannelConnectionListSerializer(serializers.ModelSerializer):
    """Lightweight serializer for list views."""

    class Meta:
        model = ChannelConnection
        fields = ['id', 'channel_code', 'connection_name', 'status', 'last_sync_at', 'created_at']


class ChannelSKUMappingSerializer(serializers.ModelSerializer):
    class Meta:
        model = ChannelSKUMapping
        fields = [
            'id', 'connection', 'nexus_variant_id', 'channel_sku',
            'channel_variant_id', 'channel_listing_id', 'channel_warehouse_code',
            'is_active', 'last_inventory_pushed_qty', 'last_inventory_pushed_at',
            'created_at', 'updated_at',
        ]


class ChannelWebhookLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = ChannelWebhookLog
        fields = [
            'id', 'connection', 'event_type', 'channel_event_id',
            'signature_valid', 'processing_result', 'processing_error',
            'received_at', 'processed_at',
        ]


class ChannelPushLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = ChannelPushLog
        fields = [
            'id', 'connection', 'push_type', 'entity_id',
            'response_status', 'success', 'attempt_count',
            'error_message', 'pushed_at',
        ]


class SyncJobSerializer(serializers.ModelSerializer):
    progress_label = serializers.SerializerMethodField()

    class Meta:
        model = SyncJob
        fields = [
            'id', 'sync_type', 'channel_code', 'status', 'progress_pct',
            'progress_label', 'total_entities', 'processed_entities',
            'failed_entities', 'entity_ids', 'errors_json',
            'started_at', 'completed_at', 'created_at',
        ]

    def get_progress_label(self, obj: SyncJob) -> str:
        if obj.status == 'RUNNING':
            return f"{obj.processed_entities}/{obj.total_entities}"
        return obj.status


class SyncJobCreateSerializer(serializers.Serializer):
    from apps.nexus_channels.models import SYNC_TYPE as _SYNC_TYPE
    sync_type = serializers.ChoiceField(choices=[c[0] for c in _SYNC_TYPE])
    channel_code = serializers.ChoiceField(choices=CHANNEL_CODES, required=False)
    entity_ids = serializers.ListField(child=serializers.CharField(), required=False)
    config = serializers.JSONField(required=False, default=dict)


class WebhookReplaySerializer(serializers.Serializer):
    webhook_log_id = serializers.UUIDField()


class ChannelHealthSerializer(serializers.Serializer):
    channel_code = serializers.CharField()
    connection_id = serializers.UUIDField()
    healthy = serializers.BooleanField()
    latency_ms = serializers.IntegerField(required=False)
    error = serializers.CharField(required=False)
    checked_at = serializers.DateTimeField(required=False)


class ChannelPricingRuleSerializer(serializers.ModelSerializer):
    class Meta:
        model = ChannelPricingRule
        fields = [
            'id', 'channel_code', 'product_id', 'variant_id',
            'commission_rate_pct', 'markup_pct', 'min_price_paise',
            'max_price_paise', 'price_sync_enabled', 'inventory_buffer',
            'max_qty_push', 'custom_rules_json', 'is_active',
            'created_at', 'updated_at',
        ]
