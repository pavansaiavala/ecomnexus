from django.conf import settings
from django.db import models

from apps.nexus_core.models import NexusBaseModel


class POSSession(NexusBaseModel):
    operator = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='pos_sessions',
    )
    store = models.CharField(max_length=100)
    opened_at = models.DateTimeField(auto_now_add=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    cash_opening_paise = models.BigIntegerField(default=0)
    cash_closing_paise = models.BigIntegerField(default=0)
    sales_total_paise = models.BigIntegerField(default=0)
    discrepancy_paise = models.BigIntegerField(default=0)

    class Meta:
        app_label = 'nexus_pos'
        ordering = ['-opened_at']

    def __str__(self):
        status = 'OPEN' if self.closed_at is None else 'CLOSED'
        return f"Session {self.store} ({status})"


class POSSale(NexusBaseModel):
    PAYMENT_METHOD_CHOICES = [
        ('CASH', 'Cash'),
        ('CARD', 'Card'),
        ('UPI', 'UPI'),
        ('SPLIT', 'Split Payment'),
    ]

    store = models.CharField(max_length=100)
    operator = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL,
        null=True, related_name='pos_sales',
    )
    session = models.ForeignKey(
        POSSession, on_delete=models.SET_NULL, null=True, blank=True, related_name='sales',
    )
    items_json = models.JSONField(default=list)
    subtotal_paise = models.BigIntegerField(default=0)
    tax_paise = models.BigIntegerField(default=0)
    total_paise = models.BigIntegerField(default=0)
    payment_method = models.CharField(max_length=10, choices=PAYMENT_METHOD_CHOICES)
    receipt_url = models.URLField(max_length=1000, blank=True)

    class Meta:
        app_label = 'nexus_pos'
        ordering = ['-created_at']

    def __str__(self):
        return f"POS Sale {self.total_paise} paise at {self.store}"


class ClickCollectOrder(NexusBaseModel):
    order_id = models.UUIDField(db_index=True)
    store = models.CharField(max_length=100)
    ready_at = models.DateTimeField(null=True, blank=True)
    collected_at = models.DateTimeField(null=True, blank=True)
    collection_otp = models.CharField(max_length=6, blank=True)

    class Meta:
        app_label = 'nexus_pos'

    def __str__(self):
        status = 'Collected' if self.collected_at else 'Waiting'
        return f"Click&Collect {str(self.order_id)[:8]} ({status})"
