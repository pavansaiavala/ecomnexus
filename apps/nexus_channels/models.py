"""
Channel integration data model.

Schema:
  - ChannelConnection: per (tenant, channel) credentials + config
  - ChannelAdapterSkuMapping: connection-scoped channel SKU ↔ Nexus variant (adapter layer)
  - ChannelWebhookLog: every inbound webhook for audit + idempotency
  - ChannelPushLog: every outbound push (inventory, price, fulfillment)
"""
from __future__ import annotations

from django.db import models

from apps.nexus_core.models import NexusBaseModel


CHANNEL_CODES = [
    ('AMAZON_SELLER', 'Amazon Seller Central'),
    ('AMAZON_FBA', 'Amazon FBA'),
    ('SHOPIFY', 'Shopify'),
    ('WOOCOMMERCE', 'WooCommerce'),
    ('FLIPKART', 'Flipkart'),
    ('MEESHO', 'Meesho'),
    ('MYNTRA', 'Myntra'),
    ('NYKAA', 'Nykaa'),
    ('JIOMART', 'JioMart'),
    ('SNAPDEAL', 'SnapDeal'),
    ('ONDC', 'ONDC'),
    ('WIX', 'Wix'),
    ('WEBFLOW', 'Webflow'),
]

CONNECTION_STATUS = [
    ('ACTIVE', 'Active'),
    ('PAUSED', 'Paused'),
    ('ERROR', 'Error'),
    ('REAUTH_NEEDED', 'Reauth needed'),
]

WEBHOOK_RESULT = [
    ('SUCCESS', 'Success'),
    ('FAILED', 'Failed'),
    ('DROPPED_DUPLICATE', 'Dropped duplicate'),
    ('PENDING', 'Pending'),
]

PUSH_TYPE = [
    ('INVENTORY', 'Inventory'),
    ('PRICE', 'Price'),
    ('FULFILLMENT', 'Fulfillment'),
    ('REFUND', 'Refund'),
    ('CANCEL', 'Cancel'),
]


class ChannelConnection(NexusBaseModel):
    """One row per (tenant, channel, connection_name)."""

    channel_code = models.CharField(max_length=30, choices=CHANNEL_CODES, db_index=True)
    connection_name = models.CharField(max_length=100, default='default')
    credentials = models.JSONField(default=dict, help_text='Encrypted credentials blob')
    config = models.JSONField(default=dict, help_text='buffer_stock, markup_rules, etc.')
    webhook_secret = models.CharField(max_length=128, blank=True)
    webhook_endpoint_url = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=CONNECTION_STATUS, default='ACTIVE')
    health_status = models.JSONField(default=dict)
    last_webhook_at = models.DateTimeField(null=True, blank=True)
    last_sync_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_channels'
        unique_together = ('tenant', 'channel_code', 'connection_name')
        indexes = [
            models.Index(fields=['tenant', 'status']),
            models.Index(fields=['tenant', 'channel_code']),
        ]

    def __str__(self):
        return f"{self.channel_code}:{self.connection_name}"


class ChannelAdapterSkuMapping(NexusBaseModel):
    """Connection-scoped channel SKU ↔ Nexus variant (adapter layer).

    Distinct from nexus_marketplace.ChannelSkuMapping which is product-FK-based (catalog layer).
    """

    # Override tenant FK to avoid reverse-accessor clash with nexus_marketplace.ChannelSkuMapping
    tenant = models.ForeignKey(
        'nexus_core.Tenant',
        on_delete=models.CASCADE,
        db_index=True,
        related_name='channel_adapter_sku_mappings',
    )
    connection = models.ForeignKey(
        ChannelConnection,
        on_delete=models.CASCADE,
        related_name='sku_mappings',
    )
    # Loose FK by UUID — avoids hard dependency on nexus_products for tests
    nexus_variant_id = models.UUIDField(db_index=True)
    channel_sku = models.CharField(max_length=100, db_index=True)
    channel_variant_id = models.CharField(max_length=100, blank=True)
    channel_listing_id = models.CharField(max_length=100, blank=True)
    channel_warehouse_code = models.CharField(max_length=50, blank=True)
    is_active = models.BooleanField(default=True)
    last_inventory_pushed_qty = models.IntegerField(null=True, blank=True)
    last_inventory_pushed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_channels'
        unique_together = ('connection', 'channel_sku')

    def __str__(self):
        return f"{self.connection} {self.channel_sku} → {self.nexus_variant_id}"


# Backwards-compat alias so any code still importing ChannelSKUMapping doesn't break immediately
ChannelSKUMapping = ChannelAdapterSkuMapping


class ChannelWebhookLog(NexusBaseModel):
    """Every inbound webhook. Used for idempotency + audit + replay."""

    connection = models.ForeignKey(
        ChannelConnection,
        on_delete=models.CASCADE,
        related_name='webhook_logs',
    )
    event_type = models.CharField(max_length=50, db_index=True)
    channel_event_id = models.CharField(max_length=128, blank=True, db_index=True)
    payload = models.JSONField(default=dict)
    signature_valid = models.BooleanField(default=False)
    processed_at = models.DateTimeField(null=True, blank=True)
    processing_result = models.CharField(max_length=20, choices=WEBHOOK_RESULT, default='PENDING')
    processing_error = models.TextField(blank=True)
    received_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = 'nexus_channels'
        indexes = [
            models.Index(fields=['tenant', 'event_type', '-received_at']),
            models.Index(fields=['connection', 'processing_result']),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=['connection', 'channel_event_id'],
                condition=models.Q(channel_event_id__gt=''),
                name='unique_channel_event_id',
            ),
        ]

    def __str__(self):
        return f"{self.connection} {self.event_type} @ {self.received_at}"


class ChannelPushLog(NexusBaseModel):
    """Every outbound push to a channel."""

    connection = models.ForeignKey(
        ChannelConnection,
        on_delete=models.CASCADE,
        related_name='push_logs',
    )
    push_type = models.CharField(max_length=30, choices=PUSH_TYPE, db_index=True)
    entity_id = models.UUIDField(null=True, blank=True, db_index=True)
    request_payload = models.JSONField(default=dict)
    response_status = models.IntegerField(null=True, blank=True)
    response_body = models.JSONField(default=dict)
    success = models.BooleanField(default=False)
    attempt_count = models.IntegerField(default=1)
    error_message = models.TextField(blank=True)
    pushed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = 'nexus_channels'
        indexes = [
            models.Index(fields=['tenant', 'push_type', '-pushed_at']),
            models.Index(fields=['connection', 'success']),
        ]

    def __str__(self):
        return f"{self.connection} {self.push_type} @ {self.pushed_at}"
