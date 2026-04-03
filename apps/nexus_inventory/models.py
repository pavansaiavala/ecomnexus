from django.db import models

from apps.nexus_core.models import NexusBaseModel


class StockBucket(NexusBaseModel):
    BUCKET_TYPE_CHOICES = [
        ('AVAILABLE', 'Available'),
        ('SOFT_RESERVED', 'Soft Reserved'),
        ('HARD_RESERVED', 'Hard Reserved'),
        ('IN_TRANSFER_PREP', 'In Transfer Prep'),
        ('DAMAGED', 'Damaged'),
        ('QUARANTINE', 'Quarantine'),
    ]

    product = models.ForeignKey(
        'nexus_products.Product', on_delete=models.CASCADE, related_name='stock_buckets'
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant', on_delete=models.CASCADE,
        null=True, blank=True, related_name='stock_buckets'
    )
    warehouse = models.CharField(max_length=100)
    bucket_type = models.CharField(max_length=20, choices=BUCKET_TYPE_CHOICES, default='AVAILABLE')
    quantity = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_inventory'
        unique_together = ('tenant', 'product', 'variant', 'warehouse', 'bucket_type')

    def __str__(self):
        return f"{self.product.sku} | {self.warehouse} | {self.bucket_type}: {self.quantity}"


class PlatformInventory(NexusBaseModel):
    product = models.ForeignKey(
        'nexus_products.Product', on_delete=models.CASCADE, related_name='platform_inventory'
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant', on_delete=models.CASCADE,
        null=True, blank=True, related_name='platform_inventory'
    )
    platform = models.CharField(max_length=50)
    confirmed_qty = models.IntegerField(default=0)
    in_transit_qty = models.IntegerField(default=0)
    reorder_point = models.IntegerField(default=0)
    safety_stock = models.IntegerField(default=0)
    min_transfer_qty = models.IntegerField(default=0)
    max_stock = models.IntegerField(default=0)
    sales_velocity_7d = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    sales_velocity_30d = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    days_of_supply = models.IntegerField(default=0)
    last_synced_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_inventory'
        unique_together = ('tenant', 'product', 'variant', 'platform')
        verbose_name_plural = 'Platform Inventory'

    def __str__(self):
        return f"{self.product.sku} on {self.platform}: {self.confirmed_qty}"


class InventoryTransaction(NexusBaseModel):
    product = models.ForeignKey(
        'nexus_products.Product', on_delete=models.CASCADE, related_name='inventory_transactions'
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant', on_delete=models.CASCADE,
        null=True, blank=True, related_name='inventory_transactions'
    )
    from_bucket = models.ForeignKey(
        StockBucket, on_delete=models.SET_NULL, null=True, blank=True, related_name='outgoing'
    )
    to_bucket = models.ForeignKey(
        StockBucket, on_delete=models.SET_NULL, null=True, blank=True, related_name='incoming'
    )
    quantity = models.IntegerField()
    reason = models.CharField(max_length=255)
    reference_type = models.CharField(max_length=50, blank=True)
    reference_id = models.CharField(max_length=36, blank=True)

    class Meta:
        app_label = 'nexus_inventory'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.product.sku}: {self.quantity} ({self.reason})"


class TransferOrder(NexusBaseModel):
    STATUS_CHOICES = [
        ('DRAFT', 'Draft'),
        ('CONFIRMED', 'Confirmed'),
        ('IN_TRANSIT', 'In Transit'),
        ('RECEIVED', 'Received'),
        ('DISCREPANCY', 'Discrepancy'),
        ('CLOSED', 'Closed'),
    ]

    from_warehouse = models.CharField(max_length=100)
    to_platform = models.CharField(max_length=50)
    sku_list_json = models.JSONField(default=list)
    qty_sent = models.IntegerField(default=0)
    qty_confirmed = models.IntegerField(default=0)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='DRAFT')
    carrier_awb = models.CharField(max_length=100, blank=True)
    discrepancy_qty = models.IntegerField(default=0)
    claim_ticket = models.CharField(max_length=100, blank=True)

    class Meta:
        app_label = 'nexus_inventory'

    def __str__(self):
        return f"Transfer {self.from_warehouse} → {self.to_platform} ({self.status})"


class PlatformThreshold(NexusBaseModel):
    product = models.ForeignKey(
        'nexus_products.Product', on_delete=models.CASCADE, related_name='platform_thresholds'
    )
    platform = models.CharField(max_length=50)
    reorder_point = models.IntegerField(default=0)
    min_transfer_qty = models.IntegerField(default=0)
    max_stock = models.IntegerField(default=0)
    safety_stock = models.IntegerField(default=0)
    lead_time_days = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_inventory'
        unique_together = ('tenant', 'product', 'platform')

    def __str__(self):
        return f"{self.product.sku} on {self.platform} thresholds"
