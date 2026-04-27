"""
Dukaan integration models for Nexus Bridge.
Stores credentials, order mappings, and webhook delivery logs.
"""
from django.db import models

from apps.nexus_core.models import NexusBaseModel


class DukaanConnection(NexusBaseModel):
    """
    Stores Dukaan API credentials and site information.
    One record per tenant (Dukaan store).
    """
    store_id = models.CharField(
        max_length=255,
        blank=True,
        help_text='Dukaan store ID'
    )
    store_url = models.URLField(
        max_length=1000,
        blank=True,
        help_text='Dukaan store URL'
    )
    api_key = models.TextField(
        help_text='Encrypted Dukaan API Key'
    )
    webhook_secret = models.TextField(
        blank=True,
        help_text='Webhook signature secret for verification'
    )
    webhook_ids = models.JSONField(
        default=list,
        help_text='IDs of registered webhooks in Dukaan'
    )
    is_active = models.BooleanField(default=True)
    disconnected_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_dukaan'
        indexes = [
            models.Index(fields=['tenant', 'is_active']),
        ]

    def __str__(self):
        return f"Dukaan {self.store_url or self.store_id} ({'active' if self.is_active else 'disconnected'})"


class DukaanOrderMapping(NexusBaseModel):
    """
    Maps Dukaan orders to Nexus orders for idempotency and reconciliation.
    """
    dukaan_order_id = models.CharField(max_length=100, db_index=True)
    dukaan_order_number = models.CharField(max_length=100, blank=True)
    nexus_order = models.ForeignKey(
        'nexus_orders.Order',
        on_delete=models.CASCADE,
        related_name='dukaan_mappings',
    )
    dukaan_status = models.CharField(max_length=50, blank=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_dukaan'
        unique_together = ('tenant', 'dukaan_order_id')
        indexes = [
            models.Index(fields=['tenant', 'dukaan_order_id']),
            models.Index(fields=['tenant', 'nexus_order']),
        ]

    def __str__(self):
        return f"{self.dukaan_order_id} → {self.nexus_order.order_number}"


class DukaanWebhookLog(NexusBaseModel):
    """
    Audit log for Dukaan webhook deliveries.
    Supports idempotency and debugging.
    """
    STATUS_CHOICES = [
        ('received', 'Received'),
        ('processed', 'Processed'),
        ('failed', 'Failed'),
        ('duplicate', 'Duplicate'),
    ]

    event_type = models.CharField(max_length=100, db_index=True)
    dukaan_delivery_id = models.CharField(
        max_length=100,
        blank=True,
        db_index=True,
        help_text='Dukaan webhook delivery ID for idempotency'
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
        app_label = 'nexus_dukaan'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'event_type', 'status']),
            models.Index(fields=['tenant', 'dukaan_delivery_id']),
        ]

    def __str__(self):
        return f"{self.event_type} [{self.status}] {self.created_at}"


class DukaanInventoryMapping(NexusBaseModel):
    """
    Maps Dukaan inventory items to Nexus products/variants.
    """
    dukaan_product_id = models.CharField(max_length=100, db_index=True)
    dukaan_variant_id = models.CharField(max_length=100, blank=True)
    product = models.ForeignKey(
        'nexus_products.Product',
        on_delete=models.CASCADE,
        related_name='dukaan_inventory_mappings',
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='dukaan_inventory_mappings',
    )
    is_active = models.BooleanField(default=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_dukaan'
        unique_together = ('tenant', 'dukaan_product_id', 'dukaan_variant_id')
        indexes = [
            models.Index(fields=['tenant', 'dukaan_product_id']),
            models.Index(fields=['tenant', 'product', 'variant']),
        ]

    def __str__(self):
        variant_sku = self.variant.sku if self.variant else 'N/A'
        return f"{self.dukaan_product_id} → {self.product.sku}/{variant_sku}"
