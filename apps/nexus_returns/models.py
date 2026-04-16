from django.conf import settings
from django.db import models

from apps.nexus_core.models import NexusBaseModel


class Return(NexusBaseModel):
    """Full return lifecycle from request to refund."""

    STATUS_CHOICES = [
        ('REQUESTED', 'Requested'),
        ('APPROVED', 'Approved'),
        ('REJECTED', 'Rejected'),
        ('PICKUP_SCHEDULED', 'Pickup Scheduled'),
        ('IN_TRANSIT', 'In Transit'),
        ('RECEIVED', 'Received'),
        ('QC_PASS', 'QC Pass'),
        ('QC_FAIL', 'QC Fail'),
        ('REFUNDED', 'Refunded'),
    ]
    REASON_CHOICES = [
        ('WRONG_PRODUCT', 'Wrong Product Received'),
        ('DAMAGED', 'Damaged / Defective'),
        ('SIZE_FIT', 'Size / Fit Issue'),
        ('QUALITY', 'Quality Not as Expected'),
        ('NOT_AS_DESCRIBED', 'Not as Described'),
        ('CHANGED_MIND', 'Changed Mind'),
        ('LATE_DELIVERY', 'Late Delivery'),
        ('OTHER', 'Other'),
    ]

    order = models.ForeignKey(
        'nexus_orders.Order', on_delete=models.PROTECT, related_name='returns',
    )
    customer = models.ForeignKey(
        'nexus_customers.Customer', on_delete=models.PROTECT, related_name='returns',
    )
    reason = models.CharField(max_length=30, choices=REASON_CHOICES)
    reason_detail = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='REQUESTED')
    images_json = models.JSONField(default=list)

    # AI analysis
    ai_verdict = models.CharField(max_length=30, blank=True)
    ai_confidence = models.IntegerField(default=0)
    ai_reasoning = models.TextField(blank=True)
    ai_flags_json = models.JSONField(default=list)

    # Operator
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='approved_returns',
    )
    refund_amount_paise = models.BigIntegerField(default=0)

    # QC
    qc_result = models.CharField(max_length=20, blank=True)
    qc_notes = models.TextField(blank=True)
    qc_photos_json = models.JSONField(default=list)
    qc_completed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='qc_returns',
    )

    class Meta:
        app_label = 'nexus_returns'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'status']),
            models.Index(fields=['tenant', 'order']),
        ]

    def __str__(self):
        return f"Return #{str(self.pk)[:8]} — {self.status}"


class ReturnLineItem(NexusBaseModel):
    """Which items from the order are being returned."""

    return_request = models.ForeignKey(
        Return, on_delete=models.CASCADE, related_name='line_items',
    )
    order_line_item = models.ForeignKey(
        'nexus_orders.OrderLineItem', on_delete=models.PROTECT,
        related_name='return_lines',
    )
    quantity = models.IntegerField(default=1)
    reason = models.CharField(max_length=30, choices=Return.REASON_CHOICES, blank=True)

    class Meta:
        app_label = 'nexus_returns'

    def __str__(self):
        return f"{self.order_line_item.sku} x{self.quantity}"


class ReturnShipment(NexusBaseModel):
    """Reverse logistics — pickup and return transit tracking."""

    return_request = models.OneToOneField(
        Return, on_delete=models.CASCADE, related_name='shipment',
    )
    carrier = models.ForeignKey(
        'nexus_logistics.Carrier', on_delete=models.SET_NULL,
        null=True, blank=True, related_name='return_shipments',
    )
    awb = models.CharField(max_length=100, blank=True, db_index=True)
    pickup_scheduled_at = models.DateTimeField(null=True, blank=True)
    picked_up_at = models.DateTimeField(null=True, blank=True)
    received_at = models.DateTimeField(null=True, blank=True)
    qc_completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_returns'

    def __str__(self):
        return f"Return shipment AWB: {self.awb or 'pending'}"
