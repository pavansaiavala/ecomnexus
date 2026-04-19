from django.db import models

from apps.nexus_core.models import NexusBaseModel


class B2BAccount(NexusBaseModel):
    PAYMENT_TERMS_CHOICES = [
        ('NET30', 'Net 30'),
        ('NET60', 'Net 60'),
        ('NET90', 'Net 90'),
        ('PREPAID', 'Prepaid'),
    ]

    customer = models.OneToOneField(
        'nexus_customers.Customer', on_delete=models.CASCADE, related_name='b2b_account',
    )
    company_name = models.CharField(max_length=255)
    gstin = models.CharField(max_length=15, blank=True)
    credit_limit_paise = models.BigIntegerField(default=0)
    payment_terms = models.CharField(max_length=10, choices=PAYMENT_TERMS_CHOICES, default='PREPAID')
    account_manager = models.ForeignKey(
        'nexus_core.User', on_delete=models.SET_NULL,
        null=True, blank=True, related_name='managed_b2b_accounts',
    )
    outstanding_paise = models.BigIntegerField(default=0)
    # B2B-060: consolidated invoicing
    consolidation_enabled = models.BooleanField(
        default=False,
        help_text='When True, orders are rolled up into a single monthly invoice',
    )
    billing_contact_email = models.EmailField(
        blank=True,
        help_text='Email address for consolidated invoice delivery',
    )

    class Meta:
        app_label = 'nexus_b2b'

    def __str__(self):
        return f"{self.company_name} ({self.payment_terms})"

    @property
    def available_credit_paise(self):
        return max(0, self.credit_limit_paise - self.outstanding_paise)


class B2BPurchaseOrder(NexusBaseModel):
    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('CREDIT_APPROVED', 'Credit Approved'),
        ('REJECTED', 'Rejected'),
        ('FULFILLED', 'Fulfilled'),
    ]

    b2b_account = models.ForeignKey(
        B2BAccount, on_delete=models.CASCADE, related_name='purchase_orders',
    )
    po_number = models.CharField(max_length=50, db_index=True)
    items_json = models.JSONField(default=list)
    total_paise = models.BigIntegerField(default=0)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    credit_check_passed = models.BooleanField(default=False)

    class Meta:
        app_label = 'nexus_b2b'
        unique_together = ('tenant', 'po_number')
        ordering = ['-created_at']

    def __str__(self):
        return f"PO {self.po_number} — {self.total_paise} paise ({self.status})"


class B2BPriceTier(NexusBaseModel):
    """Volume and account-specific pricing."""

    product = models.ForeignKey(
        'nexus_products.Product', on_delete=models.CASCADE, related_name='b2b_price_tiers',
    )
    b2b_account = models.ForeignKey(
        B2BAccount, on_delete=models.CASCADE, related_name='price_tiers',
        null=True, blank=True, help_text='Null = applies to all B2B accounts',
    )
    min_quantity = models.IntegerField(default=1)
    price_paise = models.BigIntegerField()

    class Meta:
        app_label = 'nexus_b2b'
        ordering = ['min_quantity']

    def __str__(self):
        account = self.b2b_account.company_name if self.b2b_account else 'All'
        return f"{self.product.sku} qty>={self.min_quantity}: {self.price_paise} paise ({account})"


# ── Phase 7 B2B additions ─────────────────────────────────────────────────


class B2BQuote(NexusBaseModel):
    """
    B2B sales quote. Progresses through DRAFT → SENT → COUNTER → ACCEPTED → CONVERTED.
    On CONVERTED: a confirmed Order is created referencing this quote.
    """
    STATUS_CHOICES = [
        ('DRAFT',      'Draft'),
        ('SENT',       'Sent to Customer'),
        ('COUNTER',    'Customer Counter-Offer'),
        ('ACCEPTED',   'Customer Accepted'),
        ('REJECTED',   'Rejected'),
        ('CONVERTED',  'Converted to Order'),
        ('EXPIRED',    'Expired'),
    ]

    b2b_account   = models.ForeignKey(B2BAccount, on_delete=models.CASCADE, related_name='quotes')
    quote_number  = models.CharField(max_length=50, db_index=True)
    status        = models.CharField(max_length=15, choices=STATUS_CHOICES, default='DRAFT')
    line_items_json = models.JSONField(
        default=list,
        help_text='[{product_id, variant_id, sku, qty, unit_price_paise, discount_paise, notes}]',
    )
    subtotal_paise   = models.BigIntegerField(default=0)
    discount_paise   = models.BigIntegerField(default=0)
    total_paise      = models.BigIntegerField(default=0)
    payment_terms    = models.CharField(max_length=10, choices=B2BAccount.PAYMENT_TERMS_CHOICES, default='NET30')
    delivery_date_committed = models.DateField(null=True, blank=True)
    valid_until      = models.DateField(null=True, blank=True)
    special_conditions = models.TextField(blank=True)
    notes            = models.TextField(blank=True)

    # Counter-offer tracking
    customer_counter_json = models.JSONField(default=dict)

    # Conversion
    converted_order_id = models.UUIDField(null=True, blank=True)
    sent_at     = models.DateTimeField(null=True, blank=True)
    accepted_at = models.DateTimeField(null=True, blank=True)
    created_by_manager = models.ForeignKey(
        'nexus_core.User', null=True, blank=True,
        on_delete=models.SET_NULL, related_name='created_b2b_quotes',
    )

    class Meta:
        app_label = 'nexus_b2b'
        unique_together = ('tenant', 'quote_number')
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'status']),
            models.Index(fields=['tenant', 'b2b_account', 'status']),
        ]

    def __str__(self):
        return f'Quote {self.quote_number} — {self.b2b_account.company_name} ({self.status})'


class B2BApprovalRecord(NexusBaseModel):
    """
    Internal approval record for a B2B order.
    Created when an order value exceeds the auto-approval threshold.
    Approval matrix (per MOD-04 Section 3.2):
      < auto_threshold   → auto-approved
      > sales_threshold  → Sales Manager
      > admin_threshold  → Super Admin
      > credit_limit     → Super Admin regardless of value
    """
    DECISION_CHOICES = [
        ('PENDING',  'Pending'),
        ('APPROVED', 'Approved'),
        ('REJECTED', 'Rejected'),
    ]

    order        = models.ForeignKey('nexus_orders.Order', on_delete=models.CASCADE, related_name='b2b_approvals')
    b2b_account  = models.ForeignKey(B2BAccount, on_delete=models.CASCADE, related_name='approval_records')
    required_role = models.CharField(max_length=30, help_text='SALES_MANAGER or SUPER_ADMIN')
    decision      = models.CharField(max_length=10, choices=DECISION_CHOICES, default='PENDING')
    decided_by    = models.ForeignKey(
        'nexus_core.User', null=True, blank=True,
        on_delete=models.SET_NULL, related_name='b2b_approval_decisions',
    )
    decided_at    = models.DateTimeField(null=True, blank=True)
    rejection_reason = models.TextField(blank=True)
    order_value_paise = models.BigIntegerField(default=0)

    class Meta:
        app_label = 'nexus_b2b'
        ordering = ['-created_at']

    def __str__(self):
        return f'Approval {self.order.order_number} — {self.decision}'


class B2BInvoice(NexusBaseModel):
    """
    B2B credit invoice. Tracks payment due dates and collections lifecycle.
    """
    STATUS_CHOICES = [
        ('DRAFT',            'Draft'),
        ('ISSUED',           'Issued'),
        ('PAYMENT_DUE',      'Payment Due'),
        ('PARTIALLY_PAID',   'Partially Paid'),
        ('PAID',             'Paid'),
        ('OVERDUE',          'Overdue'),
        ('DISPUTED',         'Disputed'),
        ('WRITTEN_OFF',      'Written Off'),
    ]

    order         = models.ForeignKey('nexus_orders.Order', on_delete=models.PROTECT, related_name='b2b_invoices')
    b2b_account   = models.ForeignKey(B2BAccount, on_delete=models.PROTECT, related_name='invoices')
    invoice_number = models.CharField(max_length=50, db_index=True)
    status        = models.CharField(max_length=20, choices=STATUS_CHOICES, default='DRAFT')
    total_paise   = models.BigIntegerField()
    paid_paise    = models.BigIntegerField(default=0)
    payment_terms = models.CharField(max_length=10, choices=B2BAccount.PAYMENT_TERMS_CHOICES)
    issued_at     = models.DateTimeField(null=True, blank=True)
    due_date      = models.DateField(null=True, blank=True, db_index=True)
    paid_at       = models.DateTimeField(null=True, blank=True)
    reminder_sent_count = models.IntegerField(default=0)
    is_disputed   = models.BooleanField(default=False)
    dispute_reason = models.TextField(blank=True)

    @property
    def outstanding_paise(self):
        return self.total_paise - self.paid_paise

    @property
    def days_overdue(self):
        if self.due_date and self.status in ('PAYMENT_DUE', 'OVERDUE'):
            from django.utils import timezone
            delta = timezone.now().date() - self.due_date
            return max(0, delta.days)
        return 0

    class Meta:
        app_label = 'nexus_b2b'
        unique_together = ('tenant', 'invoice_number')
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'status']),
            models.Index(fields=['tenant', 'due_date']),
            models.Index(fields=['tenant', 'b2b_account', 'status']),
        ]

    def __str__(self):
        return f'B2BInvoice {self.invoice_number} — {self.status}'


class B2BCreditLedger(NexusBaseModel):
    """
    Immutable credit ledger per B2B account.
    Every change in credit — order debit, payment credit, credit note — writes one row.
    Pattern: identical to StockLedger (Phase 4) and AuditLog (Phase 3).
    """
    ENTRY_TYPE_CHOICES = [
        ('SALE_DEBIT',    'Order Confirmed — Credit Extended'),
        ('PAYMENT_CREDIT','Customer Payment Received'),
        ('CREDIT_NOTE',   'Cancellation / Return Credit Note'),
        ('DEBIT_NOTE',    'Return Deduction or Short Delivery'),
        ('WRITE_OFF',     'Debt Write-Off'),
        ('LIMIT_ADJUST',  'Credit Limit Adjustment'),
    ]

    b2b_account  = models.ForeignKey(B2BAccount, on_delete=models.CASCADE, related_name='credit_ledger')
    entry_type   = models.CharField(max_length=20, choices=ENTRY_TYPE_CHOICES)
    amount_paise = models.BigIntegerField(help_text='Positive = debit (credit used), Negative = credit (credit returned)')
    balance_after_paise = models.BigIntegerField(help_text='outstanding_paise after this entry')
    reference_type = models.CharField(max_length=20, choices=[
        ('ORDER', 'Order'), ('PAYMENT', 'Payment'), ('INVOICE', 'Invoice'),
        ('RETURN', 'Return'), ('MANUAL', 'Manual'),
    ])
    reference_id = models.CharField(max_length=36)
    notes        = models.TextField(blank=True)

    class Meta:
        app_label = 'nexus_b2b'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'b2b_account', 'created_at']),
        ]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            from django.db import IntegrityError
            raise IntegrityError('B2BCreditLedger entries are immutable.')
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        from django.db import IntegrityError
        raise IntegrityError('B2BCreditLedger entries cannot be deleted.')

    def __str__(self):
        direction = '+' if self.amount_paise >= 0 else ''
        return f'{self.entry_type}: {direction}{self.amount_paise}p → balance={self.balance_after_paise}p'


# ── B2B-060: Consolidated Invoice ─────────────────────────────────────────────


class ConsolidatedInvoice(NexusBaseModel):
    """
    Monthly consolidated invoice for B2B accounts with consolidation_enabled=True.
    Aggregates all delivered orders for a given month into a single document.
    Numbering: CONS-{YYYY}-{MM}-{seq:06d}
    """
    STATUS_CHOICES = [
        ('DRAFT',   'Draft'),
        ('ISSUED',  'Issued'),
        ('PAID',    'Paid'),
        ('OVERDUE', 'Overdue'),
    ]

    b2b_account     = models.ForeignKey(
        B2BAccount, on_delete=models.PROTECT, related_name='consolidated_invoices',
    )
    invoice_number  = models.CharField(max_length=50, db_index=True)
    period_year     = models.IntegerField(help_text='Year of the billing period (e.g. 2026)')
    period_month    = models.IntegerField(help_text='Month of the billing period (1-12)')
    status          = models.CharField(max_length=10, choices=STATUS_CHOICES, default='DRAFT')
    total_paise     = models.BigIntegerField(default=0)
    cgst_paise      = models.BigIntegerField(default=0)
    sgst_paise      = models.BigIntegerField(default=0)
    igst_paise      = models.BigIntegerField(default=0)
    # JSON: [{order_id, order_number, delivered_at, subtotal_paise, cgst_paise, sgst_paise, igst_paise, total_paise}]
    line_items_json = models.JSONField(default=list)
    pdf_url         = models.URLField(blank=True)
    emailed_at      = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_b2b'
        unique_together = ('tenant', 'b2b_account', 'period_year', 'period_month')
        ordering = ['-period_year', '-period_month']
        indexes = [
            models.Index(fields=['tenant', 'b2b_account', 'period_year', 'period_month']),
        ]

    def __str__(self):
        return f'CONS {self.invoice_number} — {self.b2b_account.company_name} ({self.period_year}-{self.period_month:02d})'
