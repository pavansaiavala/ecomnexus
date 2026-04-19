from django.conf import settings
from django.db import models

from apps.nexus_core.models import NexusBaseModel


class Return(NexusBaseModel):
    """Full return lifecycle from request to refund."""

    STATUS_CHOICES = [
        ('REQUESTED', 'Requested'),
        ('APPROVED', 'Approved'),
        ('REJECTED', 'Rejected'),
        ('LABEL_GENERATED', 'Return Label Generated'),
        ('PICKED_UP', 'Picked Up by Carrier'),
        ('IN_TRANSIT', 'In Transit'),
        ('RECEIVED', 'Received at Warehouse'),
        ('QC_IN_PROGRESS', 'QC In Progress'),
        ('QC_PASSED', 'QC Passed'),
        ('QC_FAILED', 'QC Failed'),
        ('REFUND_INITIATED', 'Refund Initiated'),
        ('REFUNDED', 'Refunded'),
        ('REPLACEMENT_DISPATCHED', 'Replacement Dispatched'),
        ('CLOSED', 'Closed'),
        ('LABEL_GENERATION_FAILED', 'Label Generation Failed'),
        # Legacy aliases (keep for existing DB rows)
        ('PICKUP_SCHEDULED', 'Pickup Scheduled (legacy)'),
        ('QC_PASS', 'QC Pass (legacy)'),
        ('QC_FAIL', 'QC Fail (legacy)'),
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
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='REQUESTED')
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

    # ── Phase 8 additions ─────────────────────────────────────────────
    QC_GRADE_CHOICES = [
        ('A', 'Grade A — Original condition, fully resalable'),
        ('B', 'Grade B — Minor cosmetic damage, refurbish bin'),
        ('C', 'Grade C — Significant damage, scrap/write-off'),
    ]

    qc_grade = models.CharField(
        max_length=1, choices=QC_GRADE_CHOICES, blank=True,
        help_text='Set during QC inspection',
    )
    qc_started_at = models.DateTimeField(null=True, blank=True)
    label_url = models.URLField(max_length=1000, blank=True)
    label_generated_at = models.DateTimeField(null=True, blank=True)
    pickup_awb = models.CharField(max_length=100, blank=True)
    picked_up_at = models.DateTimeField(null=True, blank=True)
    received_at_warehouse = models.DateTimeField(null=True, blank=True)
    refund_method = models.CharField(
        max_length=20,
        choices=[('ORIGINAL', 'Back to original payment'), ('STORE_CREDIT', 'Store credit')],
        default='ORIGINAL',
    )
    exchange_order_id = models.UUIDField(null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    return_policy_id = models.UUIDField(
        null=True, blank=True,
        help_text='ReturnPolicy applied at time of request',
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

    def issue_refund(self, amount_paise: int = None, notes: dict = None):
        """
        Trigger the refund flow for this return:
          Return.issue_refund() → Payment.refund via Celery →
          provider.refund() → create CreditNote → notify customer

        Closes RET-030.
        """
        import logging
        _logger = logging.getLogger(__name__)

        if self.status not in ('QC_PASSED', 'QC_PASS', 'QC_COMPLETED', 'RECEIVED'):
            raise ValueError(
                f'Return {self.pk} is in state {self.status} — '
                'must be QC_PASSED or RECEIVED to issue refund'
            )

        # Determine refund amount
        refund_amount = amount_paise or self.refund_amount_paise
        if not refund_amount or refund_amount <= 0:
            raise ValueError('refund_amount_paise must be positive')

        # Locate the associated Payment
        from apps.nexus_payments.models import Payment, Refund
        payment = Payment.objects.all_tenants().filter(
            tenant=self.tenant,
            order_id=self.order_id,
            status__in=('CAPTURED', 'PAID'),
        ).order_by('-created_at').first()

        if not payment:
            raise ValueError(
                f'No captured payment found for order {self.order_id}'
            )

        # Validate refund doesn't exceed invoice
        try:
            from apps.nexus_finance.models import Invoice
            invoice = Invoice.objects.all_tenants().filter(
                tenant=self.tenant, order_id=self.order_id,
            ).first()
            if invoice and refund_amount > invoice.grand_total_paise:
                raise ValueError(
                    f'Refund {refund_amount} paise exceeds invoice '
                    f'{invoice.grand_total_paise} paise — rejected'
                )
        except ImportError:
            pass

        # Check we're not over-refunding the payment
        existing_refunded = sum(
            r.amount_paise for r in payment.refunds.filter(
                status__in=('INITIATED', 'PROCESSING', 'COMPLETED')
            )
        )
        max_refundable = payment.amount_paise - existing_refunded
        if refund_amount > max_refundable:
            raise ValueError(
                f'Refund {refund_amount} exceeds max refundable {max_refundable} paise'
            )

        # Create Refund record
        refund = Refund.objects.create(
            tenant=self.tenant,
            payment=payment,
            amount_paise=refund_amount,
            reason='RETURN',
            status='INITIATED',
        )

        # Update Return status
        self.status = 'REFUND_INITIATED'
        self.save(update_fields=['status', 'updated_at'])

        # Dispatch async task
        from apps.nexus_payments.tasks import process_payment_refund
        process_payment_refund.delay(
            refund_id=str(refund.id),
            notes=notes or {'return_id': str(self.pk)},
        )

        _logger.info(
            'Return %s: issue_refund dispatched — Refund %s, amount %s paise',
            self.pk, refund.id, refund_amount,
        )
        return refund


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


class ReturnPolicy(NexusBaseModel):
    """
    Per-tenant return eligibility configuration.
    Evaluated when a return request is created.

    return_window_days: default window for all reasons.
    reason_overrides_json: {reason_code: days} — e.g. {"CHANGED_MIND": 7, "DAMAGED": 30}
    max_returns_per_order: 0 = unlimited.
    auto_approve_below_paise: returns < this value are auto-approved.
    """
    name = models.CharField(max_length=255, default='Default Policy')
    return_window_days = models.IntegerField(default=7)
    reason_overrides_json = models.JSONField(
        default=dict,
        help_text='{"CHANGED_MIND": 7, "DAMAGED": 30, "WRONG_PRODUCT": 30}',
    )
    max_returns_per_order = models.IntegerField(default=0)
    auto_approve_below_paise = models.BigIntegerField(default=0)
    grade_b_refund_pct = models.DecimalField(
        max_digits=5, decimal_places=2, default=70,
        help_text='Refund % for Grade B returns',
    )
    allow_exchange = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        app_label = 'nexus_returns'

    def get_window_days(self, reason: str) -> int:
        overrides = self.reason_overrides_json or {}
        return overrides.get(reason, self.return_window_days)

    def __str__(self):
        return f'{self.name} ({self.return_window_days}d default)'


class ReturnExchange(NexusBaseModel):
    """
    Links a return to a replacement order.
    Created when customer opts for exchange instead of refund.
    """
    return_request = models.OneToOneField(
        Return, on_delete=models.CASCADE, related_name='exchange',
    )
    replacement_order = models.ForeignKey(
        'nexus_orders.Order',
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name='exchange_source',
    )
    replacement_sku = models.CharField(max_length=100, blank=True)
    replacement_size = models.CharField(max_length=50, blank=True)
    status = models.CharField(
        max_length=20,
        choices=[
            ('PENDING', 'Pending'),
            ('ORDER_CREATED', 'Replacement Order Created'),
            ('DISPATCHED', 'Dispatched'),
            ('DELIVERED', 'Delivered'),
            ('CANCELLED', 'Cancelled'),
        ],
        default='PENDING',
    )
    notes = models.TextField(blank=True)

    class Meta:
        app_label = 'nexus_returns'

    def __str__(self):
        return f'Exchange for Return#{str(self.return_request_id)[:8]}'
