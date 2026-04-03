from django.conf import settings
from django.db import models

from apps.nexus_core.models import NexusBaseModel


class Ticket(NexusBaseModel):
    TYPE_CHOICES = [
        ('NDR', 'Non-Delivery Report'),
        ('RETURN', 'Return Request'),
        ('FRAUD', 'Fraud Detection'),
        ('INVENTORY', 'Inventory Discrepancy'),
        ('RECONCILIATION', 'Reconciliation Issue'),
        ('SLA', 'SLA Breach'),
        ('COMPLAINT', 'Customer Complaint'),
        ('QUALITY', 'Quality Check'),
    ]
    PRIORITY_CHOICES = [
        ('LOW', 'Low'),
        ('MEDIUM', 'Medium'),
        ('HIGH', 'High'),
        ('CRITICAL', 'Critical'),
    ]
    STATUS_CHOICES = [
        ('AI_PROCESSED', 'AI Processed'),
        ('PENDING_REVIEW', 'Pending Review'),
        ('CONFIRMED', 'Confirmed'),
        ('OVERRIDDEN', 'Overridden'),
        ('ESCALATED', 'Escalated'),
        ('RESOLVED', 'Resolved'),
    ]

    type = models.CharField(max_length=20, choices=TYPE_CHOICES, db_index=True)
    priority = models.CharField(max_length=10, choices=PRIORITY_CHOICES, default='MEDIUM')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING_REVIEW')
    reference_id = models.CharField(max_length=36, blank=True, db_index=True)

    # AI analysis fields
    ai_verdict = models.TextField(blank=True)
    ai_confidence = models.IntegerField(default=0)
    ai_reasoning = models.TextField(blank=True)
    ai_flags_json = models.JSONField(default=list)
    zeron_task = models.ForeignKey(
        'nexus_zeron.ZeronTask', on_delete=models.SET_NULL,
        null=True, blank=True, related_name='tickets'
    )

    # Operator action
    operator_action = models.TextField(blank=True)
    override_reason = models.TextField(blank=True)
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='resolved_tickets'
    )

    class Meta:
        app_label = 'nexus_tickets'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'type', 'status']),
            models.Index(fields=['tenant', 'status', 'created_at']),
        ]

    def __str__(self):
        return f"{self.type} #{str(self.pk)[:8]} ({self.status})"

    @property
    def is_low_confidence(self):
        return self.ai_confidence < 60


class TicketContext(NexusBaseModel):
    """Rich data snapshot fed to AI for analysis."""

    ticket = models.OneToOneField(
        Ticket, on_delete=models.CASCADE, related_name='context'
    )
    context_json = models.JSONField(default=dict)

    class Meta:
        app_label = 'nexus_tickets'

    def __str__(self):
        return f"Context for {self.ticket}"


class AIOverride(NexusBaseModel):
    """Learning dataset — every time an operator overrides AI verdict."""

    ticket = models.ForeignKey(
        Ticket, on_delete=models.CASCADE, related_name='overrides'
    )
    original_verdict = models.TextField()
    operator_choice = models.TextField()
    reason = models.TextField()

    class Meta:
        app_label = 'nexus_tickets'
        ordering = ['-created_at']

    def __str__(self):
        return f"Override on {self.ticket}: {self.original_verdict} → {self.operator_choice}"
