from django.conf import settings
from django.db import models

from apps.nexus_core.models import NexusBaseModel


class ZeronPrompt(NexusBaseModel):
    """Versioned prompt management for each AI task type."""

    task_type = models.CharField(max_length=100, db_index=True)
    version = models.IntegerField(default=1)
    system_prompt = models.TextField()
    user_template = models.TextField()
    output_schema_json = models.JSONField(default=dict)
    is_active = models.BooleanField(default=True)

    class Meta:
        app_label = 'nexus_zeron'
        unique_together = ('tenant', 'task_type', 'version')
        ordering = ['-version']

    def __str__(self):
        status = 'ACTIVE' if self.is_active else 'INACTIVE'
        return f"{self.task_type} v{self.version} ({status})"


class ZeronTask(NexusBaseModel):
    """Log of every AI inference request and result."""

    PROVIDER_CHOICES = [
        ('OLLAMA', 'Ollama (Local)'),
        ('GEMINI', 'Gemini API'),
        ('CLAUDE', 'Claude API'),
    ]
    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('RUNNING', 'Running'),
        ('COMPLETED', 'Completed'),
        ('FAILED', 'Failed'),
        ('RATE_LIMITED', 'Rate Limited'),
    ]

    task_type = models.CharField(max_length=100, db_index=True)
    input_json = models.JSONField()
    output_json = models.JSONField(null=True, blank=True)
    provider = models.CharField(max_length=20, choices=PROVIDER_CHOICES)
    model = models.CharField(max_length=100)
    tokens_in = models.IntegerField(default=0)
    tokens_out = models.IntegerField(default=0)
    latency_ms = models.IntegerField(default=0)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    error_message = models.TextField(blank=True)
    prompt = models.ForeignKey(
        ZeronPrompt, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='tasks'
    )

    class Meta:
        app_label = 'nexus_zeron'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'task_type', 'created_at']),
        ]

    def __str__(self):
        return f"{self.task_type} via {self.provider} ({self.status})"

    @property
    def total_tokens(self):
        return self.tokens_in + self.tokens_out


class ZeronRateLimit(models.Model):
    """Per-tenant AI rate limit tracking. Not a NexusBaseModel — no soft delete."""

    tenant = models.ForeignKey(
        'nexus_core.Tenant', on_delete=models.CASCADE, db_index=True
    )
    window_start = models.DateTimeField()
    window_type = models.CharField(
        max_length=10,
        choices=[('HOURLY', 'Hourly'), ('DAILY', 'Daily')],
        default='HOURLY',
    )
    request_count = models.IntegerField(default=0)
    token_count = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_zeron'
        unique_together = ('tenant', 'window_start', 'window_type')

    def __str__(self):
        return f"{self.tenant} {self.window_type}: {self.request_count} reqs, {self.token_count} tokens"


# ──────────────────────────────────────────────────────────────────
# AIDecisionLog
# ──────────────────────────────────────────────────────────────────


class AIDecisionLog(NexusBaseModel):
    """
    Audit log of every AI decision point.
    When AI suggests something and a human does (or does not) accept it,
    this record is created. Used for training data, model improvement,
    and regulatory audit of automated decisions.
    """
    ENTITY_TYPE_CHOICES = [
        ('ORDER',     'Order Risk Score'),
        ('NDR',       'NDR Recommendation'),
        ('RETURN',    'Return QC Grade Suggestion'),
        ('TICKET',    'Ticket Triage'),
        ('INVENTORY', 'Reorder Suggestion'),
        ('CUSTOMER',  'Churn Prediction'),
        ('CAMPAIGN',  'Campaign Copy'),
        ('FRAUD',     'Fraud Detection'),
    ]

    DECISION_OUTCOME_CHOICES = [
        ('ACCEPTED',   'Human accepted AI suggestion'),
        ('OVERRIDDEN', 'Human overrode AI suggestion'),
        ('IGNORED',    'Human took a different action'),
        ('PENDING',    'Not yet acted upon'),
    ]

    entity_type = models.CharField(max_length=20, choices=ENTITY_TYPE_CHOICES, db_index=True)
    entity_id = models.UUIDField(db_index=True)
    task = models.ForeignKey(
        'nexus_zeron.ZeronTask',
        on_delete=models.SET_NULL, null=True,
        related_name='decision_logs'
    )

    # What AI suggested
    ai_verdict = models.JSONField(
        help_text='Structured AI output (varies by entity_type)'
    )
    ai_confidence = models.IntegerField(help_text='0-100')
    ai_reasoning = models.TextField(blank=True)

    # What human did
    decision_outcome = models.CharField(
        max_length=15, choices=DECISION_OUTCOME_CHOICES, default='PENDING'
    )
    operator = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL, null=True, blank=True
    )
    operator_choice = models.JSONField(
        null=True, blank=True,
        help_text='What the operator actually did (when different from AI)'
    )
    operator_notes = models.TextField(blank=True)
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_zeron'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'entity_type', 'decision_outcome']),
            models.Index(fields=['tenant', 'entity_type', 'entity_id']),
        ]

    def __str__(self):
        return f"{self.entity_type}:{self.entity_id} — {self.decision_outcome}"
