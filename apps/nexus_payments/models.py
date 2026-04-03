from django.db import models

from apps.nexus_core.models import NexusBaseModel


class Payment(NexusBaseModel):
    METHOD_CHOICES = [
        ('UPI', 'UPI'),
        ('CARD', 'Card'),
        ('NET_BANKING', 'Net Banking'),
        ('WALLET', 'Wallet'),
        ('COD', 'Cash on Delivery'),
    ]
    STATUS_CHOICES = [
        ('INITIATED', 'Initiated'),
        ('PENDING', 'Pending'),
        ('CAPTURED', 'Captured'),
        ('FAILED', 'Failed'),
        ('REFUNDED', 'Refunded'),
    ]

    order_id = models.UUIDField(db_index=True, null=True, blank=True)
    amount_paise = models.BigIntegerField(help_text='Amount in smallest currency unit (paise)')
    currency = models.CharField(max_length=3, default='INR')
    method = models.CharField(max_length=20, choices=METHOD_CHOICES)
    gateway = models.CharField(max_length=50)
    gateway_ref = models.CharField(max_length=255, blank=True, db_index=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='INITIATED')
    captured_at = models.DateTimeField(null=True, blank=True)
    webhook_payload = models.JSONField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_payments'
        ordering = ['-created_at']

    def __str__(self):
        return f"Payment {self.gateway_ref} — {self.amount_paise} paise ({self.status})"


class Refund(NexusBaseModel):
    STATUS_CHOICES = [
        ('INITIATED', 'Initiated'),
        ('PROCESSING', 'Processing'),
        ('COMPLETED', 'Completed'),
        ('FAILED', 'Failed'),
    ]

    payment = models.ForeignKey(Payment, on_delete=models.CASCADE, related_name='refunds')
    amount_paise = models.BigIntegerField(help_text='Refund amount in paise')
    reason = models.CharField(max_length=500)
    gateway_ref = models.CharField(max_length=255, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='INITIATED')
    initiated_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_payments'
        ordering = ['-initiated_at']

    def __str__(self):
        return f"Refund {self.amount_paise} paise on {self.payment.gateway_ref} ({self.status})"


class PaymentLink(NexusBaseModel):
    order_id = models.UUIDField(db_index=True, null=True, blank=True)
    url = models.URLField(max_length=1000)
    amount_paise = models.BigIntegerField(help_text='Amount in paise')
    gateway = models.CharField(max_length=50)
    expires_at = models.DateTimeField()
    paid_at = models.DateTimeField(null=True, blank=True)
    reminder_sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_payments'

    def __str__(self):
        return f"PaymentLink {self.amount_paise} paise via {self.gateway}"


class CODRemittance(NexusBaseModel):
    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('MATCHED', 'Matched'),
        ('DISCREPANCY', 'Discrepancy'),
        ('NOT_COLLECTED', 'Not Collected'),
        ('WRITTEN_OFF', 'Written Off'),
    ]

    order = models.ForeignKey(
        'nexus_orders.Order', on_delete=models.PROTECT,
        related_name='cod_remittances', null=True, blank=True,
    )
    carrier_code = models.CharField(max_length=50, blank=True)
    carrier = models.CharField(max_length=50)
    awb = models.CharField(max_length=100, blank=True, db_index=True)
    expected_paise = models.BigIntegerField(default=0)
    received_paise = models.BigIntegerField(default=0)
    remittance_date = models.DateField(null=True, blank=True)
    remittance_ref = models.CharField(max_length=255, blank=True)
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='PENDING')
    discrepancy_paise = models.BigIntegerField(default=0)
    notes = models.TextField(blank=True)

    class Meta:
        app_label = 'nexus_payments'

    def __str__(self):
        return f"COD {self.awb}: expected {self.expected_paise}, received {self.received_paise}"
