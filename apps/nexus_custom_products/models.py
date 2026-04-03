from django.db import models

from apps.nexus_core.models import NexusBaseModel


class PrintVendor(NexusBaseModel):
    API_TYPE_CHOICES = [
        ('PRINTFUL', 'Printful'),
        ('PRINTIFY', 'Printify'),
        ('CUSTOM', 'Custom API'),
    ]

    name = models.CharField(max_length=255)
    api_type = models.CharField(max_length=10, choices=API_TYPE_CHOICES)
    api_credentials_encrypted = models.TextField(blank=True)
    supported_product_types_json = models.JSONField(default=list)
    turnaround_days = models.IntegerField(default=5)

    class Meta:
        app_label = 'nexus_custom_products'

    def __str__(self):
        return f"{self.name} ({self.api_type})"


class ProductionJob(NexusBaseModel):
    STATUS_CHOICES = [
        ('QUEUED', 'Queued'),
        ('DESIGN_APPROVAL', 'Design Approval'),
        ('IN_PRODUCTION', 'In Production'),
        ('QC', 'Quality Check'),
        ('READY', 'Ready'),
        ('DISPATCHED', 'Dispatched'),
    ]

    order_line_item_id = models.UUIDField(db_index=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='QUEUED')
    vendor = models.ForeignKey(
        PrintVendor, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='production_jobs',
    )
    design_file_url = models.URLField(max_length=1000, blank=True)
    customer_spec_json = models.JSONField(default=dict)
    production_sla_hours = models.IntegerField(default=72)
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_custom_products'
        ordering = ['-created_at']

    def __str__(self):
        return f"Job {str(self.order_line_item_id)[:8]} ({self.status})"


class DesignApproval(NexusBaseModel):
    production_job = models.ForeignKey(
        ProductionJob, on_delete=models.CASCADE, related_name='approvals',
    )
    preview_url = models.URLField(max_length=1000)
    sent_to_customer_at = models.DateTimeField(null=True, blank=True)
    customer_approved_at = models.DateTimeField(null=True, blank=True)
    changes_requested_json = models.JSONField(default=list)

    class Meta:
        app_label = 'nexus_custom_products'

    def __str__(self):
        status = 'Approved' if self.customer_approved_at else 'Pending'
        return f"Design for {self.production_job} ({status})"
