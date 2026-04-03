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
