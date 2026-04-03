from django.db import models

from apps.nexus_core.models import NexusBaseModel


class NotificationTemplate(NexusBaseModel):
    CHANNEL_CHOICES = [
        ('EMAIL', 'Email'),
        ('SMS', 'SMS'),
        ('WHATSAPP', 'WhatsApp'),
        ('PUSH', 'Push Notification'),
    ]

    event_type = models.CharField(max_length=100)
    channel = models.CharField(max_length=10, choices=CHANNEL_CHOICES)
    subject = models.CharField(max_length=500, blank=True)
    body_template = models.TextField()
    variables_json = models.JSONField(default=list)
    is_active = models.BooleanField(default=True)

    class Meta:
        app_label = 'nexus_notifications'
        unique_together = ('tenant', 'event_type', 'channel')

    def __str__(self):
        return f"{self.event_type} via {self.channel}"


class NotificationLog(NexusBaseModel):
    STATUS_CHOICES = [
        ('SENT', 'Sent'),
        ('FAILED', 'Failed'),
        ('DELIVERED', 'Delivered'),
    ]

    recipient_phone = models.CharField(max_length=20, blank=True)
    recipient_email = models.EmailField(blank=True)
    template = models.ForeignKey(
        NotificationTemplate, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='logs'
    )
    channel = models.CharField(max_length=10, choices=NotificationTemplate.CHANNEL_CHOICES)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='SENT')
    provider = models.CharField(max_length=50, blank=True)
    error_msg = models.TextField(blank=True)
    sent_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = 'nexus_notifications'
        ordering = ['-sent_at']

    def __str__(self):
        recipient = self.recipient_phone or self.recipient_email
        return f"{self.channel} to {recipient} ({self.status})"


class NotificationPreference(NexusBaseModel):
    customer = models.ForeignKey(
        'nexus_customers.Customer', on_delete=models.CASCADE,
        related_name='notification_preferences'
    )
    channel = models.CharField(max_length=10, choices=NotificationTemplate.CHANNEL_CHOICES)
    event_type = models.CharField(max_length=100)
    is_enabled = models.BooleanField(default=True)

    class Meta:
        app_label = 'nexus_notifications'
        unique_together = ('tenant', 'customer', 'channel', 'event_type')

    def __str__(self):
        status = 'ON' if self.is_enabled else 'OFF'
        return f"{self.customer} — {self.event_type} via {self.channel}: {status}"
