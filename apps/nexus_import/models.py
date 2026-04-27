from django.db import models

from apps.nexus_core.models import NexusBaseModel

STATUS_CHOICES = [
    ('PENDING', 'Pending'),
    ('UPLOADING', 'Uploading'),
    ('MAPPING', 'Awaiting Mapping'),
    ('PROCESSING', 'Processing'),
    ('DONE', 'Done'),
    ('PARTIAL', 'Partial'),
    ('FAILED', 'Failed'),
]

SOURCE_CHOICES = [
    ('CSV', 'CSV'),
    ('XLSX', 'XLSX'),
    ('WOOCOMMERCE', 'WooCommerce CSV'),
    ('SHOPIFY', 'Shopify CSV'),
    ('API', 'API'),
    ('GTIN', 'GTIN Bulk'),
]


class ProductImportJob(NexusBaseModel):
    file_name = models.CharField(max_length=500, blank=True)
    file_url = models.CharField(max_length=2000, blank=True)  # S3/local path
    source = models.CharField(max_length=20, choices=SOURCE_CHOICES, default='CSV')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    total_rows = models.IntegerField(default=0)
    processed_rows = models.IntegerField(default=0)
    created_rows = models.IntegerField(default=0)
    updated_rows = models.IntegerField(default=0)
    skipped_rows = models.IntegerField(default=0)
    error_rows = models.IntegerField(default=0)
    field_mapping = models.JSONField(default=dict)   # {csv_col: model_field}
    detected_columns = models.JSONField(default=list)  # columns found in file
    preview_rows = models.JSONField(default=list)    # first 5 rows for preview
    errors_json = models.JSONField(default=list)     # [{row, field, error, data}]
    dry_run = models.BooleanField(default=False)
    update_existing = models.BooleanField(default=True)  # update if SKU exists
    skip_errors = models.BooleanField(default=True)      # continue on row errors
    error_message = models.TextField(blank=True)         # job-level error
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    # GTIN batch
    gtins_json = models.JSONField(default=list)  # for GTIN source jobs

    class Meta:
        app_label = 'nexus_import'
        ordering = ['-created_at']

    def __str__(self):
        return f"ImportJob({self.source}, {self.status}, tenant={self.tenant_id})"
