from django.db import models

from apps.nexus_core.models import NexusBaseModel


class IntegrationConfig(NexusBaseModel):
    INTEGRATION_TYPE_CHOICES = [
        ('TALLY', 'Tally ERP'),
        ('WHATSAPP', 'WhatsApp Cloud API'),
        ('ONDC', 'ONDC Protocol'),
        ('RAZORPAY', 'Razorpay'),
        ('PAYU', 'PayU'),
        ('STRIPE', 'Stripe'),
    ]

    integration_type = models.CharField(max_length=20, choices=INTEGRATION_TYPE_CHOICES)
    config = models.JSONField(default=dict)
    is_active = models.BooleanField(default=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_integrations'
        unique_together = ('tenant', 'integration_type')

    def __str__(self):
        return f"{self.integration_type} ({'active' if self.is_active else 'inactive'})"


class IntegrationLog(NexusBaseModel):
    DIRECTION_CHOICES = [
        ('INBOUND', 'Inbound'),
        ('OUTBOUND', 'Outbound'),
    ]
    STATUS_CHOICES = [
        ('SUCCESS', 'Success'),
        ('FAILED', 'Failed'),
        ('PENDING', 'Pending'),
    ]

    integration_type = models.CharField(max_length=20)
    direction = models.CharField(max_length=10, choices=DIRECTION_CHOICES)
    event = models.CharField(max_length=100)
    payload = models.JSONField(default=dict)
    response = models.JSONField(default=dict)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='PENDING')
    error = models.TextField(blank=True)
    duration_ms = models.IntegerField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_integrations'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'integration_type', 'status']),
            models.Index(fields=['tenant', 'created_at']),
        ]

    def __str__(self):
        return f"{self.integration_type} {self.direction} {self.event} [{self.status}]"
