from django.db import models

from apps.nexus_core.models import NexusBaseModel


class ERPSyncLog(NexusBaseModel):
    """Log of every sync operation between Nexus and ERPNext."""

    DIRECTION_CHOICES = [
        ('TO_ERP', 'Nexus to ERPNext'),
        ('FROM_ERP', 'ERPNext to Nexus'),
    ]
    ENTITY_TYPE_CHOICES = [
        ('SALES_INVOICE', 'Sales Invoice'),
        ('CREDIT_NOTE', 'Credit Note'),
        ('PAYMENT_ENTRY', 'Payment Entry'),
        ('PURCHASE_ORDER', 'Purchase Order'),
        ('JOURNAL_ENTRY', 'Journal Entry'),
    ]
    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('SYNCING', 'Syncing'),
        ('SUCCESS', 'Success'),
        ('FAILED', 'Failed'),
        ('RETRY', 'Retry'),
    ]

    direction = models.CharField(max_length=10, choices=DIRECTION_CHOICES)
    entity_type = models.CharField(max_length=20, choices=ENTITY_TYPE_CHOICES)
    nexus_id = models.CharField(max_length=36, db_index=True)
    erp_doctype = models.CharField(max_length=100)
    erp_name = models.CharField(max_length=255, blank=True)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='PENDING')
    error_msg = models.TextField(blank=True)
    request_payload = models.JSONField(null=True, blank=True)
    response_payload = models.JSONField(null=True, blank=True)
    synced_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_erp'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'entity_type', 'status']),
        ]

    def __str__(self):
        return f"{self.direction} {self.entity_type} ({self.status})"


class ERPMapping(NexusBaseModel):
    """Bidirectional ID mapping between Nexus and ERPNext."""

    nexus_model = models.CharField(max_length=100)
    nexus_id = models.CharField(max_length=36, db_index=True)
    erp_doctype = models.CharField(max_length=100)
    erp_name = models.CharField(max_length=255, db_index=True)

    class Meta:
        app_label = 'nexus_erp'
        unique_together = ('tenant', 'nexus_model', 'nexus_id')

    def __str__(self):
        return f"{self.nexus_model}:{self.nexus_id} <-> {self.erp_doctype}:{self.erp_name}"
