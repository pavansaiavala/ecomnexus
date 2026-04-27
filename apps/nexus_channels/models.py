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
    ('EBAY', 'eBay'),
    ('FACEBOOK', 'Facebook / Meta'),
    ('INSTAGRAM', 'Instagram'),
    ('WHATSAPP', 'WhatsApp Business'),
    ('DUKAAN', 'Dukaan'),
    ('HOSTINGER', 'Hostinger eCommerce'),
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

SYNC_TYPE = [
    ('PRODUCT', 'Product'),
    ('INVENTORY', 'Inventory'),
    ('PRICE', 'Price'),
    ('ORDER', 'Order'),
    ('FULFILLMENT', 'Fulfillment'),
    ('REFUND', 'Refund'),
]

SYNC_STATUS = [
    ('PENDING', 'Pending'),
    ('RUNNING', 'Running'),
    ('COMPLETED', 'Completed'),
    ('FAILED', 'Failed'),
    ('QUARANTINED', 'Quarantined'),
    ('PARTIAL', 'Partial'),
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
        return f"{self.connection} {self.channel_sku} -> {self.nexus_variant_id}"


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


class SyncJob(NexusBaseModel):
    """Tracks batch sync operations across channels."""

    sync_type = models.CharField(max_length=30, choices=SYNC_TYPE, db_index=True)
    channel_code = models.CharField(max_length=30, choices=CHANNEL_CODES, blank=True, db_index=True)
    status = models.CharField(max_length=20, choices=SYNC_STATUS, default='PENDING', db_index=True)
    progress_pct = models.PositiveSmallIntegerField(default=0)
    total_entities = models.PositiveIntegerField(default=0)
    processed_entities = models.PositiveIntegerField(default=0)
    failed_entities = models.PositiveIntegerField(default=0)
    entity_ids = models.JSONField(default=list, help_text='List of entity IDs being synced')
    errors_json = models.JSONField(default=dict, blank=True)
    config = models.JSONField(default=dict, blank=True, help_text='Channel-specific sync config')
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_channels'
        indexes = [
            models.Index(fields=['tenant', 'sync_type', '-created_at']),
            models.Index(fields=['tenant', 'status', '-created_at']),
            models.Index(fields=['channel_code', 'status']),
        ]

    def __str__(self):
        return f"{self.sync_type}:{self.channel_code or 'all'} {self.status}"


class ChannelCategoryMapping(NexusBaseModel):
    """Maps internal product categories to channel-specific category IDs."""

    # Override tenant FK to avoid reverse-accessor clash
    tenant = models.ForeignKey(
        'nexus_core.Tenant',
        on_delete=models.CASCADE,
        db_index=True,
        related_name='channel_category_mappings',
    )
    internal_category_id = models.UUIDField(db_index=True)
    internal_category_name = models.CharField(max_length=200)
    channel_code = models.CharField(max_length=30, choices=CHANNEL_CODES, db_index=True)
    channel_category_id = models.CharField(max_length=200)
    channel_category_name = models.CharField(max_length=300, blank=True)
    channel_parent_id = models.CharField(max_length=200, blank=True)
    attributes_mapping = models.JSONField(
        default=dict, blank=True,
        help_text='Channel-specific attribute requirements per category'
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        app_label = 'nexus_channels'
        unique_together = ('tenant', 'internal_category_id', 'channel_code')
        indexes = [
            models.Index(fields=['tenant', 'channel_code', 'is_active']),
        ]

    def __str__(self):
        return f"{self.internal_category_name} -> {self.channel_code}:{self.channel_category_id}"


class ChannelPricingRule(NexusBaseModel):
    """Per-channel pricing rules: commission, markup, min price."""

    # Override tenant FK to avoid reverse-accessor clash
    tenant = models.ForeignKey(
        'nexus_core.Tenant',
        on_delete=models.CASCADE,
        db_index=True,
        related_name='channel_pricing_rules',
    )
    channel_code = models.CharField(max_length=30, choices=CHANNEL_CODES, db_index=True)
    product_id = models.UUIDField(null=True, blank=True, db_index=True)
    variant_id = models.UUIDField(null=True, blank=True, db_index=True)
    # Global rule when product/variant is null
    commission_rate_pct = models.DecimalField(max_digits=5, decimal_places=2, default=0.00)
    markup_pct = models.DecimalField(max_digits=5, decimal_places=2, default=0.00)
    min_price_paise = models.PositiveIntegerField(null=True, blank=True)
    max_price_paise = models.PositiveIntegerField(null=True, blank=True)
    price_sync_enabled = models.BooleanField(default=True)
    inventory_buffer = models.PositiveIntegerField(default=0)
    max_qty_push = models.PositiveIntegerField(null=True, blank=True)
    custom_rules_json = models.JSONField(default=dict, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        app_label = 'nexus_channels'
        indexes = [
            models.Index(fields=['tenant', 'channel_code', 'is_active']),
            models.Index(fields=['tenant', 'product_id', 'channel_code']),
            models.Index(fields=['tenant', 'variant_id', 'channel_code']),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=['tenant', 'channel_code', 'product_id', 'variant_id'],
                condition=models.Q(product_id__isnull=False) | models.Q(variant_id__isnull=False),
                name='unique_channel_pricing_rule_per_entity',
            ),
        ]

    def __str__(self):
        scope = 'global' if not self.product_id and not self.variant_id else f"product={self.product_id}"
        return f"{self.channel_code} {scope} commission={self.commission_rate_pct}%"

    def calculate_channel_price(self, base_price_paise: int) -> int:
        """Apply commission and markup to base price."""
        from decimal import Decimal
        price = Decimal(base_price_paise)
        # Apply markup first
        if self.markup_pct:
            price = price * (Decimal('1') + Decimal(self.markup_pct) / Decimal('100'))
        # Commission is deducted from payout, not added to price (seller decision)
        # But we return the selling price here; commission is for reporting
        result = int(price.quantize(Decimal('1')))
        if self.min_price_paise and result < self.min_price_paise:
            return self.min_price_paise
        if self.max_price_paise and result > self.max_price_paise:
            return self.max_price_paise
        return result
