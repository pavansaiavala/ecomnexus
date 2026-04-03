from django.db import models

from apps.nexus_core.models import NexusBaseModel


class WarrantyRecord(NexusBaseModel):
    order_line_item_id = models.UUIDField(db_index=True)
    customer = models.ForeignKey(
        'nexus_customers.Customer', on_delete=models.CASCADE, related_name='warranties',
    )
    product = models.ForeignKey(
        'nexus_products.Product', on_delete=models.CASCADE, related_name='warranties',
    )
    serial_number = models.CharField(max_length=100, blank=True)
    warranty_months = models.IntegerField()
    start_date = models.DateField()
    expiry_date = models.DateField()
    is_active = models.BooleanField(default=True)
    claim_count = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_warranty'

    def __str__(self):
        return f"Warranty {self.product} until {self.expiry_date}"


class WarrantyClaim(NexusBaseModel):
    STATUS_CHOICES = [
        ('OPEN', 'Open'),
        ('IN_REVIEW', 'In Review'),
        ('APPROVED', 'Approved'),
        ('REJECTED', 'Rejected'),
        ('RESOLVED', 'Resolved'),
    ]

    warranty = models.ForeignKey(
        WarrantyRecord, on_delete=models.CASCADE, related_name='claims',
    )
    customer = models.ForeignKey(
        'nexus_customers.Customer', on_delete=models.CASCADE, related_name='warranty_claims',
    )
    issue_description = models.TextField()
    images_json = models.JSONField(default=list)
    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default='OPEN')
    resolution_notes = models.TextField(blank=True)

    class Meta:
        app_label = 'nexus_warranty'
        ordering = ['-created_at']

    def __str__(self):
        return f"Claim on {self.warranty.product} ({self.status})"


class ExpiryBatch(NexusBaseModel):
    """FEFO (First Expiry First Out) tracking for perishable/expirable products."""

    product = models.ForeignKey(
        'nexus_products.Product', on_delete=models.CASCADE, related_name='expiry_batches',
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant', on_delete=models.SET_NULL,
        null=True, blank=True, related_name='expiry_batches',
    )
    batch_number = models.CharField(max_length=100)
    manufacture_date = models.DateField(null=True, blank=True)
    expiry_date = models.DateField()
    quantity_remaining = models.IntegerField(default=0)
    location = models.CharField(max_length=100, blank=True)

    class Meta:
        app_label = 'nexus_warranty'
        ordering = ['expiry_date']
        unique_together = ('tenant', 'product', 'batch_number')

    def __str__(self):
        return f"Batch {self.batch_number} expires {self.expiry_date} (qty: {self.quantity_remaining})"
