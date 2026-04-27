"""
Hostinger integration models for Nexus Bridge.
Stores credentials, order mappings, and webhook delivery logs.
"""
from django.db import models

from apps.nexus_core.models import NexusBaseModel


class HostingerConnection(NexusBaseModel):
    """
    Stores Hostinger API credentials and site information.
    One record per tenant (Hostinger site).
    """
    site_id = models.CharField(
        max_length=255,
        unique=True,
        help_text='Hostinger site ID'
    )
    site_url = models.URLField(
        max_length=1000,
        help_text='Hostinger site URL'
    )
    api_key = models.TextField(
        help_text='Encrypted Hostinger API key'
    )
    webhook_secret = models.TextField(
        blank=True,
        help_text='Webhook signing secret for verification'
    )
    is_active = models.BooleanField(default=True)
    disconnected_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_hostinger'
        indexes = [
            models.Index(fields=['tenant', 'is_active']),
        ]

    def __str__(self):
        return f"Hostinger {self.site_url} ({'active' if self.is_active else 'disconnected'})"


class HostingerOrderMapping(NexusBaseModel):
    """
    Maps Hostinger orders to Nexus orders for idempotency and reconciliation.
    """
    hostinger_order_id = models.CharField(max_length=100, db_index=True)
    hostinger_order_number = models.CharField(max_length=100, blank=True)
    nexus_order = models.ForeignKey(
        'nexus_orders.Order',
        on_delete=models.CASCADE,
        related_name='hostinger_mappings',
    )
    hostinger_status = models.CharField(max_length=50, blank=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_hostinger'
        unique_together = ('tenant', 'hostinger_order_id')
        indexes = [
            models.Index(fields=['tenant', 'hostinger_order_id']),
            models.Index(fields=['tenant', 'nexus_order']),
        ]

    def __str__(self):
        return f"{self.hostinger_order_id} → {self.nexus_order.order_number}"


class HostingerWebhookLog(NexusBaseModel):
    """
    Audit log for Hostinger webhook deliveries.
    Supports idempotency and debugging.
    """
    STATUS_CHOICES = [
        ('received', 'Received'),
        ('processed', 'Processed'),
        ('failed', 'Failed'),
        ('duplicate', 'Duplicate'),
    ]

    event_type = models.CharField(max_length=100, db_index=True)
    hostinger_delivery_id = models.CharField(
        max_length=100,
        blank=True,
        db_index=True,
        help_text='Hostinger webhook delivery ID for idempotency'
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
        app_label = 'nexus_hostinger'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'event_type', 'status']),
            models.Index(fields=['tenant', 'hostinger_delivery_id']),
        ]

    def __str__(self):
        return f"{self.event_type} [{self.status}] {self.created_at}"


class HostingerInventoryMapping(NexusBaseModel):
    """
    Maps Hostinger inventory items to Nexus products/variants.
    """
    hostinger_inventory_item_id = models.CharField(max_length=100, db_index=True)
    hostinger_product_id = models.CharField(max_length=100, blank=True)
    product = models.ForeignKey(
        'nexus_products.Product',
        on_delete=models.CASCADE,
        related_name='hostinger_inventory_mappings',
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='hostinger_inventory_mappings',
    )
    is_active = models.BooleanField(default=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_hostinger'
        unique_together = ('tenant', 'hostinger_inventory_item_id')
        indexes = [
            models.Index(fields=['tenant', 'hostinger_inventory_item_id']),
            models.Index(fields=['tenant', 'product', 'variant']),
        ]

    def __str__(self):
        variant_sku = self.variant.sku if self.variant else 'N/A'
        return f"{self.hostinger_inventory_item_id} → {self.product.sku}/{variant_sku}"
