"""
Wix integration models for Nexus Bridge.
Stores credentials, order mappings, and webhook delivery logs.
"""
from django.db import models

from apps.nexus_core.models import NexusBaseModel


class WixConnection(NexusBaseModel):
    """
    Stores Wix OAuth credentials and site information.
    One record per tenant (Wix site).
    """
    site_id = models.CharField(
        max_length=255,
        unique=True,
        help_text='Wix site ID (from OAuth flow)'
    )
    site_url = models.URLField(
        max_length=1000,
        help_text='Wix site URL'
    )
    access_token = models.TextField(
        help_text='Encrypted OAuth access token'
    )
    refresh_token = models.TextField(
        blank=True,
        help_text='Encrypted OAuth refresh token'
    )
    token_expires_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text='Access token expiration timestamp'
    )
    scopes = models.JSONField(
        default=list,
        help_text='Granted OAuth scopes'
    )
    webhook_ids = models.JSONField(
        default=list,
        help_text='IDs of registered webhooks in Wix'
    )
    is_active = models.BooleanField(default=True)
    disconnected_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_wix'
        indexes = [
            models.Index(fields=['tenant', 'is_active']),
        ]

    def __str__(self):
        return f"Wix {self.site_url} ({'active' if self.is_active else 'disconnected'})"


class WixOrderMapping(NexusBaseModel):
    """
    Maps Wix orders to Nexus orders for idempotency and reconciliation.
    """
    wix_order_id = models.CharField(max_length=100, db_index=True)
    wix_order_number = models.CharField(max_length=100, blank=True)
    nexus_order = models.ForeignKey(
        'nexus_orders.Order',
        on_delete=models.CASCADE,
        related_name='wix_mappings',
    )
    wix_status = models.CharField(max_length=50, blank=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_wix'
        unique_together = ('tenant', 'wix_order_id')
        indexes = [
            models.Index(fields=['tenant', 'wix_order_id']),
            models.Index(fields=['tenant', 'nexus_order']),
        ]

    def __str__(self):
        return f"{self.wix_order_id} → {self.nexus_order.order_number}"


class WixWebhookLog(NexusBaseModel):
    """
    Audit log for Wix webhook deliveries.
    Supports idempotency and debugging.
    """
    STATUS_CHOICES = [
        ('received', 'Received'),
        ('processed', 'Processed'),
        ('failed', 'Failed'),
        ('duplicate', 'Duplicate'),
    ]

    event_type = models.CharField(max_length=100, db_index=True)
    wix_delivery_id = models.CharField(
        max_length=100,
        blank=True,
        db_index=True,
        help_text='Wix webhook delivery ID for idempotency'
    )
    payload = models.JSONField(default=dict)
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='received'
    )
    processed_at = models.DateTimeField(null=True, blank=True)
    error_message = models.TextField(blank=True)

    class Meta:
        app_label = 'nexus_wix'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'event_type', 'status']),
            models.Index(fields=['tenant', 'wix_delivery_id']),
        ]

    def __str__(self):
        return f"{self.event_type} [{self.status}] {self.created_at}"


class WixInventoryMapping(NexusBaseModel):
    """
    Maps Wix inventory items to Nexus products/variants.
    """
    wix_inventory_item_id = models.CharField(max_length=100, db_index=True)
    wix_product_id = models.CharField(max_length=100, blank=True)
    product = models.ForeignKey(
        'nexus_products.Product',
        on_delete=models.CASCADE,
        related_name='wix_inventory_mappings',
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='wix_inventory_mappings',
    )
    is_active = models.BooleanField(default=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_wix'
        unique_together = ('tenant', 'wix_inventory_item_id')
        indexes = [
            models.Index(fields=['tenant', 'wix_inventory_item_id']),
            models.Index(fields=['tenant', 'product', 'variant']),
        ]

    def __str__(self):
        variant_sku = self.variant.sku if self.variant else 'N/A'
        return f"{self.wix_inventory_item_id} → {self.product.sku}/{variant_sku}"
