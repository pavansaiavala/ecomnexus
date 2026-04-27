from django.db import models
from django.db.models import Max
from django.utils import timezone

from apps.nexus_core.models import NexusBaseModel


class TaxRule(NexusBaseModel):
    hsn_code = models.CharField(max_length=20, db_index=True)
    product_type = models.CharField(max_length=100, blank=True)
    intra_state_rate = models.DecimalField(max_digits=5, decimal_places=2)
    inter_state_rate = models.DecimalField(max_digits=5, decimal_places=2)
    cess_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_finance'
        unique_together = ('tenant', 'hsn_code', 'effective_from')

    def __str__(self):
        return f"HSN {self.hsn_code}: intra={self.intra_state_rate}% inter={self.inter_state_rate}%"


class Invoice(NexusBaseModel):
    IRN_STATUS_CHOICES = [
        ('NOT_APPLICABLE', 'Not Applicable'),
        ('PENDING_IRN', 'Pending IRN'),
        ('GENERATED', 'Generated'),
        ('FAILED', 'Failed'),
    ]

    order_id = models.UUIDField(db_index=True)
    number = models.CharField(max_length=50, db_index=True)
    gstin_seller = models.CharField(max_length=15, blank=True)
    gstin_buyer = models.CharField(max_length=15, blank=True)
    line_items_json = models.JSONField(default=list)
    subtotal_paise = models.BigIntegerField(default=0)
    cgst_paise = models.BigIntegerField(default=0)
    sgst_paise = models.BigIntegerField(default=0)
    igst_paise = models.BigIntegerField(default=0)
    cess_paise = models.BigIntegerField(default=0)
    vat_paise = models.BigIntegerField(default=0)
    grand_total_paise = models.BigIntegerField(default=0)
    pdf_url = models.URLField(max_length=1000, blank=True)

    # E-invoice fields (FIN-008)
    irn = models.CharField(max_length=100, blank=True, help_text='E-invoice IRN')
    ack_no = models.CharField(max_length=50, blank=True, help_text='IRP Acknowledgment Number')
    ack_date = models.CharField(max_length=30, blank=True, help_text='IRP Acknowledgment Date')
    signed_qr_code = models.TextField(blank=True, help_text='Base64 signed QR code from IRP')
    signed_invoice = models.TextField(blank=True, help_text='Signed invoice payload from IRP')
    irn_status = models.CharField(
        max_length=20, choices=IRN_STATUS_CHOICES, default='NOT_APPLICABLE',
        db_index=True, help_text='E-invoice IRN generation status',
    )

    is_cancelled = models.BooleanField(default=False)
    reverse_charge = models.BooleanField(default=False)
    tax_exempt = models.BooleanField(default=False)

    # Payment state (minimal — full invoice state machine is Phase 2+ work)
    amount_paid_paise = models.BigIntegerField(default=0)
    paid_at = models.DateTimeField(null=True, blank=True, db_index=True)
    payment_status = models.CharField(
        max_length=20,
        choices=[
            ('UNPAID', 'Unpaid'),
            ('PARTIALLY_PAID', 'Partially Paid'),
            ('PAID', 'Paid'),
            ('OVERDUE', 'Overdue'),
            ('WRITTEN_OFF', 'Written Off'),
        ],
        default='UNPAID',
        db_index=True,
    )
    composition_rate = models.DecimalField(
        max_digits=5, decimal_places=2, null=True, blank=True
    )
    is_interstate = models.BooleanField(default=False)
    discount_paise = models.BigIntegerField(default=0)
    shipping_paise = models.BigIntegerField(default=0)

    class Meta:
        app_label = 'nexus_finance'
        unique_together = ('tenant', 'number')
        ordering = ['-created_at']

    def __str__(self):
        return f"Invoice {self.number} — {self.grand_total_paise} paise"

    @property
    def total_tax_paise(self):
        return self.cgst_paise + self.sgst_paise + self.igst_paise + self.cess_paise + self.vat_paise


class CreditNote(NexusBaseModel):
    """
    Credit Note issued when a refund is processed against an invoiced order.
    Gapless sequence: CN-{YYYY}-{MM}-{seq:06d}
    Closes FIN-010.
    """
    REASON_CHOICES = [
        ('RETURN', 'Product Return'),
        ('PRICE_CORRECTION', 'Price Correction'),
        ('CANCELLATION', 'Order Cancellation'),
        ('GOODWILL', 'Goodwill Adjustment'),
        ('OTHER', 'Other'),
    ]

    credit_note_number = models.CharField(max_length=50, db_index=True)
    invoice = models.ForeignKey(
        Invoice, on_delete=models.PROTECT,
        related_name='credit_notes',
        help_text='Original invoice this credit note offsets',
    )
    # Link back to refund for traceability
    refund_id = models.UUIDField(null=True, blank=True, db_index=True)

    amount_paise = models.BigIntegerField(
        help_text='Total credit note value in paise (excl. GST breakdown)'
    )
    reason = models.CharField(max_length=30, choices=REASON_CHOICES, default='RETURN')
    reason_detail = models.TextField(blank=True)
    issue_date = models.DateField(default=timezone.now)

    # GST breakdown (mirrors Invoice)
    cgst_paise = models.BigIntegerField(default=0)
    sgst_paise = models.BigIntegerField(default=0)
    igst_paise = models.BigIntegerField(default=0)
    cess_paise = models.BigIntegerField(default=0)

    pdf_url = models.URLField(max_length=1000, blank=True)

    class Meta:
        app_label = 'nexus_finance'
        unique_together = ('tenant', 'credit_note_number')
        ordering = ['-created_at']

    def __str__(self):
        return f"CreditNote {self.credit_note_number} — {self.amount_paise} paise"

    @property
    def total_tax_paise(self):
        return self.cgst_paise + self.sgst_paise + self.igst_paise + self.cess_paise

    @classmethod
    def next_number(cls, tenant) -> str:
        """
        Returns the next gapless credit note number for the tenant in the
        current calendar month: CN-{YYYY}-{MM}-{seq:06d}.
        """
        now = timezone.now()
        prefix = f'CN-{now.year}-{now.month:02d}-'
        agg = cls.objects.filter(
            tenant=tenant,
            credit_note_number__startswith=prefix,
        ).aggregate(max_num=Max('credit_note_number'))

        last_number = agg['max_num']
        if last_number:
            try:
                last_seq = int(last_number.split('-')[-1])
            except (ValueError, IndexError):
                last_seq = 0
        else:
            last_seq = 0

        return f'{prefix}{(last_seq + 1):06d}'

    def generate_pdf(self) -> str:
        """
        Generates a PDF for this credit note using ReportLab.
        Returns the local file path (caller is responsible for uploading to storage).
        """
        import io
        import os
        import tempfile

        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.units import mm
        from reportlab.platypus import (
            Paragraph,
            SimpleDocTemplate,
            Spacer,
            Table,
            TableStyle,
        )
        from reportlab.lib.styles import getSampleStyleSheet

        styles = getSampleStyleSheet()
        elements = []

        # Header
        elements.append(Paragraph(f'CREDIT NOTE: {self.credit_note_number}', styles['Title']))
        elements.append(Paragraph(f'Issue Date: {self.issue_date}', styles['Normal']))
        elements.append(Paragraph(f'Against Invoice: {self.invoice.number}', styles['Normal']))
        elements.append(Spacer(1, 6 * mm))

        # Amount breakdown table
        data = [
            ['Description', 'Amount (₹)'],
            ['Credit Amount (excl. GST)', f'{self.amount_paise / 100:.2f}'],
            ['CGST', f'{self.cgst_paise / 100:.2f}'],
            ['SGST', f'{self.sgst_paise / 100:.2f}'],
            ['IGST', f'{self.igst_paise / 100:.2f}'],
            ['Cess', f'{self.cess_paise / 100:.2f}'],
            ['Total Credit', f'{(self.amount_paise + self.total_tax_paise) / 100:.2f}'],
        ]
        table = Table(data, colWidths=[120 * mm, 50 * mm])
        table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.grey),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
            ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.black),
            ('ALIGN', (1, 0), (1, -1), 'RIGHT'),
        ]))
        elements.append(table)
        elements.append(Spacer(1, 4 * mm))
        elements.append(Paragraph(f'Reason: {self.get_reason_display()}', styles['Normal']))
        if self.reason_detail:
            elements.append(Paragraph(self.reason_detail, styles['Normal']))

        # Write to temp file
        tmp = tempfile.NamedTemporaryFile(
            suffix='.pdf', delete=False,
            prefix=f'cn_{self.credit_note_number}_',
        )
        doc = SimpleDocTemplate(tmp.name, pagesize=A4)
        doc.build(elements)
        return tmp.name


class CarrierReconciliation(NexusBaseModel):
    TYPE_CHOICES = [
        ('COD_REMITTANCE', 'COD Remittance'),
        ('RTO_CHARGE', 'RTO Charge'),
        ('WEIGHT_DISPUTE', 'Weight Dispute'),
        ('NDR_DISPUTE', 'NDR Dispute'),
        ('POD_DISPUTE', 'POD Dispute'),
        ('LOST_SHIPMENT', 'Lost Shipment'),
    ]
    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('CLAIMED', 'Claimed'),
        ('SETTLED', 'Settled'),
        ('WRITTEN_OFF', 'Written Off'),
    ]

    carrier = models.CharField(max_length=50)
    shipment_id = models.UUIDField(db_index=True, null=True, blank=True)
    type = models.CharField(max_length=20, choices=TYPE_CHOICES)
    expected_paise = models.BigIntegerField(default=0)
    actual_paise = models.BigIntegerField(default=0)
    difference_paise = models.BigIntegerField(default=0)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    claim_pdf_url = models.URLField(max_length=1000, blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        app_label = 'nexus_finance'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.type} {self.carrier}: {self.difference_paise} paise ({self.status})"


class SettlementFile(NexusBaseModel):
    SOURCE_CHOICES = [
        ('CARRIER', 'Carrier'),
        ('PLATFORM', 'Platform'),
    ]

    source = models.CharField(max_length=10, choices=SOURCE_CHOICES, default='CARRIER')
    carrier = models.CharField(max_length=50, blank=True)
    platform = models.CharField(max_length=50, blank=True)
    upload_url = models.URLField(max_length=1000)
    period_start = models.DateField()
    period_end = models.DateField()
    processed_at = models.DateTimeField(null=True, blank=True)
    total_rows = models.IntegerField(default=0)
    matched_count = models.IntegerField(default=0)
    discrepancy_count = models.IntegerField(default=0)
    parsed_data_json = models.JSONField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_finance'
        ordering = ['-period_end']

    def __str__(self):
        name = self.carrier or self.platform
        return f"Settlement {name}: {self.period_start} to {self.period_end}"


class PlatformSettlement(NexusBaseModel):
    platform = models.CharField(max_length=50, db_index=True)
    settlement_ref = models.CharField(max_length=255, blank=True)
    gross_paise = models.BigIntegerField(default=0)
    commission_paise = models.BigIntegerField(default=0)
    fulfilment_fee_paise = models.BigIntegerField(default=0)
    storage_fee_paise = models.BigIntegerField(default=0)
    other_deductions_paise = models.BigIntegerField(default=0)
    net_payout_paise = models.BigIntegerField(default=0)
    order_count = models.IntegerField(default=0)
    period_start = models.DateField()
    period_end = models.DateField()

    class Meta:
        app_label = 'nexus_finance'
        ordering = ['-period_end']

    def __str__(self):
        return f"{self.platform} settlement: {self.net_payout_paise} paise net"


class ReportTemplate(NexusBaseModel):
    """
    Saved report definition. Describes what to compute and how to format output.
    """
    DOMAIN_CHOICES = [
        ('SALES',      'Sales Report'),
        ('INVENTORY',  'Inventory Report'),
        ('OPERATIONS', 'Operations / Logistics Report'),
        ('CUSTOMERS',  'Customer Analytics Report'),
        ('FINANCE',    'Finance & Reconciliation Report'),
    ]
    FORMAT_CHOICES = [
        ('JSON',  'JSON API'),
        ('CSV',   'CSV Download'),
        ('PDF',   'PDF Report'),
    ]

    name            = models.CharField(max_length=255)
    domain          = models.CharField(max_length=15, choices=DOMAIN_CHOICES, db_index=True)
    description     = models.TextField(blank=True)
    filters_json    = models.JSONField(
        default=dict,
        help_text='{"date_range": "LAST_30_DAYS|LAST_7_DAYS|MTD|YTD|CUSTOM", '
                  '"channels": [], "platforms": [], "warehouse_ids": []}'
    )
    columns_json    = models.JSONField(default=list, help_text='Ordered list of column names to include')
    schedule_cron   = models.CharField(max_length=100, blank=True, help_text='cron expression; blank = manual only')
    recipients_json = models.JSONField(default=list, help_text='Email addresses for scheduled delivery')
    output_format   = models.CharField(max_length=5, choices=FORMAT_CHOICES, default='JSON')
    is_active       = models.BooleanField(default=True)
    last_run_at     = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_finance'
        unique_together = ('tenant', 'name')

    def __str__(self):
        return f'{self.name} ({self.domain})'


class ReportRun(NexusBaseModel):
    """
    Execution log for a report. One row per run (scheduled or on-demand).
    result_url points to MinIO/S3 CSV or PDF for download.
    """
    STATUS_CHOICES = [
        ('PENDING',    'Pending'),
        ('RUNNING',    'Running'),
        ('COMPLETED',  'Completed'),
        ('FAILED',     'Failed'),
    ]

    template        = models.ForeignKey(ReportTemplate, on_delete=models.CASCADE, related_name='runs')
    status          = models.CharField(max_length=10, choices=STATUS_CHOICES, default='PENDING')
    triggered_by    = models.CharField(max_length=20, choices=[('MANUAL','Manual'),('SCHEDULE','Schedule')], default='MANUAL')
    filters_snapshot = models.JSONField(default=dict, help_text='Filters used for this run (snapshot at execution time)')
    row_count       = models.IntegerField(default=0)
    result_url      = models.URLField(max_length=1000, blank=True)
    error_message   = models.TextField(blank=True)
    started_at      = models.DateTimeField(null=True, blank=True)
    completed_at    = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_finance'
        ordering = ['-created_at']

    @property
    def duration_seconds(self):
        if self.started_at and self.completed_at:
            return int((self.completed_at - self.started_at).total_seconds())
        return 0

    def __str__(self):
        return f'{self.template.name} run — {self.status}'


class DashboardKPISnapshot(NexusBaseModel):
    """
    Cached KPI snapshot per tenant per day/hour.
    Recomputed every 5 minutes by a Celery Beat task.
    WebSocket consumers read this instead of running expensive aggregations.
    """
    snapshot_type = models.CharField(
        max_length=10,
        choices=[('DAILY', 'Daily'), ('HOURLY', 'Hourly')],
        default='DAILY',
        db_index=True,
    )
    snapshot_date = models.DateField(db_index=True)
    snapshot_hour = models.IntegerField(null=True, blank=True)
    kpis_json     = models.JSONField(
        default=dict,
        help_text=(
            '{"orders_today": 0, "revenue_today_paise": 0, "pending_orders": 0, '
            '"delivered_today": 0, "ndr_open": 0, "rto_count": 0, '
            '"shipments_today": 0, "refunds_today": 0}'
        ),
    )
    computed_at   = models.DateTimeField(auto_now=True)

    class Meta:
        app_label = 'nexus_finance'
        unique_together = ('tenant', 'snapshot_type', 'snapshot_date', 'snapshot_hour')

    def __str__(self):
        return f'{self.tenant.name} KPI {self.snapshot_date} ({self.snapshot_type})'


# ─── Financial Ledger (Double-Entry) ─────────────────────────

class FinancialLedger(NexusBaseModel):
    """
    Immutable append-only ledger. One row per side (debit OR credit).
    Rows with the same transaction_id form a balanced transaction where
    sum(debit_paise) == sum(credit_paise).

    Balance computation: SUM(debit) - SUM(credit) for a given account.
    """
    transaction_id = models.UUIDField(db_index=True, help_text='Groups debit+credit rows of one transaction')
    account = models.CharField(max_length=40, db_index=True)
    debit_paise = models.BigIntegerField(default=0)
    credit_paise = models.BigIntegerField(default=0)
    entity_type = models.CharField(max_length=30, blank=True, db_index=True)
    entity_id = models.CharField(max_length=64, blank=True, db_index=True)
    description = models.TextField(blank=True)
    occurred_at = models.DateTimeField(db_index=True)
    idempotency_key = models.CharField(max_length=128, blank=True)

    class Meta:
        app_label = 'nexus_finance'
        indexes = [
            models.Index(fields=['tenant', 'account', '-occurred_at']),
            models.Index(fields=['transaction_id']),
            models.Index(fields=['entity_type', 'entity_id']),
        ]
        constraints = [
            models.CheckConstraint(
                check=models.Q(debit_paise__gte=0) & models.Q(credit_paise__gte=0),
                name='ledger_nonnegative_amounts',
            ),
            models.CheckConstraint(
                check=models.Q(debit_paise=0) | models.Q(credit_paise=0),
                name='ledger_single_sided',
            ),
        ]

    def __str__(self):
        side = f'D{self.debit_paise}' if self.debit_paise else f'C{self.credit_paise}'
        return f'{self.account} {side}'


# ─── GST Rule Registry (Tax Engine v2) ───────────────────────

class GSTRule(NexusBaseModel):
    """
    Versioned tax rule with effective dates. Resolved by (transaction_type, hsn,
    buyer_type) at compute time. Tenant-specific rules override platform defaults.
    """
    TRANSACTION_TYPE_CHOICES = [
        ('INTRA_STATE_B2C', 'Intra-state B2C'),
        ('INTRA_STATE_B2B_REG', 'Intra-state B2B registered'),
        ('INTRA_STATE_B2B_UNREG', 'Intra-state B2B unregistered'),
        ('INTER_STATE_B2C', 'Inter-state B2C'),
        ('INTER_STATE_B2B_REG', 'Inter-state B2B registered'),
        ('EXPORT_LUT', 'Export under LUT'),
        ('EXPORT_WITH_IGST', 'Export with IGST'),
        ('SEZ_LUT', 'SEZ under LUT'),
        ('SEZ_WITH_IGST', 'SEZ with IGST'),
        ('COMPOSITION', 'Composition'),
        ('REVERSE_CHARGE', 'Reverse charge'),
        ('EU_DOMESTIC', 'EU Domestic VAT'),
        ('EU_OSS', 'EU One Stop Shop'),
        ('UAE_DOMESTIC', 'UAE VAT'),
    ]

    # Override the NexusBaseModel.tenant FK so platform-default rules
    # (applicable to every tenant) can be represented as tenant=None.
    tenant = models.ForeignKey(
        'nexus_core.Tenant',
        on_delete=models.CASCADE,
        db_index=True,
        null=True,
        blank=True,
        help_text='Leave blank for platform-default rules that apply to every tenant.',
    )
    hsn_range_start = models.CharField(max_length=10, db_index=True)
    hsn_range_end = models.CharField(max_length=10, blank=True)
    transaction_type = models.CharField(max_length=30, choices=TRANSACTION_TYPE_CHOICES, db_index=True)
    cgst_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    sgst_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    igst_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    cess_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    cess_amount_paise = models.BigIntegerField(default=0)
    vat_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    composition_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    min_taxable_value_paise = models.BigIntegerField(null=True, blank=True)
    max_taxable_value_paise = models.BigIntegerField(null=True, blank=True)
    state_code = models.CharField(max_length=2, blank=True)
    effective_from = models.DateField(db_index=True)
    effective_until = models.DateField(null=True, blank=True)
    confidence = models.DecimalField(max_digits=3, decimal_places=2, default=1.0)
    source = models.CharField(max_length=200, blank=True, help_text="e.g. 'CBIC Notification 01/2024'")
    last_verified_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_finance'
        indexes = [
            models.Index(fields=['tenant', 'transaction_type', 'hsn_range_start']),
            models.Index(fields=['effective_from', 'effective_until']),
        ]

    def __str__(self):
        return (
            f'{self.transaction_type} HSN{self.hsn_range_start}: '
            f'CGST{self.cgst_rate}/SGST{self.sgst_rate}/IGST{self.igst_rate}'
        )


# ─── ITC Reconciliation (GSTR-2A/2B Match) ─────────────────────

class ITCRecord(NexusBaseModel):
    """
    One reconciled row from an uploaded GSTR-2A/2B CSV, or the local
    counterpart of a purchase invoice that has no match in 2A.

    Populated by ``ingest_gstr2a()`` (source='2A') and by ``run_match()``
    (source='LOCAL' for MISSING_IN_2A rows).
    """

    STATUS_CHOICES = [
        ('MATCHED', 'Matched'),
        ('MISMATCH', 'Amount Mismatch'),
        ('UNCLAIMED', 'In 2A, not claimed'),
        ('MISSING_IN_2A', 'In our books, missing from 2A'),
    ]
    SOURCE_CHOICES = [
        ('2A', 'GSTR-2A upload'),
        ('2B', 'GSTR-2B upload'),
        ('LOCAL', 'Local purchase ledger'),
    ]

    invoice_number = models.CharField(max_length=64, db_index=True)
    vendor_gstin = models.CharField(max_length=15, db_index=True)

    taxable_paise = models.BigIntegerField(default=0)
    igst_paise = models.BigIntegerField(default=0)
    cgst_paise = models.BigIntegerField(default=0)
    sgst_paise = models.BigIntegerField(default=0)
    cess_paise = models.BigIntegerField(default=0)

    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default='UNCLAIMED', db_index=True,
    )
    source = models.CharField(
        max_length=10, choices=SOURCE_CHOICES, default='2A', db_index=True,
    )
    source_file = models.CharField(max_length=255, blank=True)

    # Which of our purchase Invoices this row matched (if any).
    matched_invoice_id = models.UUIDField(null=True, blank=True, db_index=True)

    # Period this row belongs to (year + month). Populated from the
    # CSV row's invoice date when present.
    period_year = models.IntegerField(null=True, blank=True, db_index=True)
    period_month = models.IntegerField(null=True, blank=True, db_index=True)

    class Meta:
        app_label = 'nexus_finance'
        unique_together = ('tenant', 'vendor_gstin', 'invoice_number', 'source')
        indexes = [
            models.Index(fields=['tenant', 'status', 'period_year', 'period_month']),
            models.Index(fields=['tenant', 'vendor_gstin']),
        ]

    @property
    def total_tax_paise(self) -> int:
        return int(self.igst_paise or 0) + int(self.cgst_paise or 0) \
            + int(self.sgst_paise or 0) + int(self.cess_paise or 0)

    def __str__(self):
        return f'ITC {self.invoice_number} ({self.vendor_gstin}) [{self.status}]'


# ─── TCS (Tax Collected at Source) Reconciliation ─────────────────────────────


class TCSRecord(NexusBaseModel):
    """
    Amazon/Flipkart deduct 1% TCS from every seller settlement.
    Each row represents one settlement-period TCS deduction from a marketplace.
    The seller reclaims these amounts via GST return (Form GSTR-8).
    """
    MARKETPLACE_CHOICES = [
        ('AMAZON', 'Amazon'),
        ('FLIPKART', 'Flipkart'),
        ('MEESHO', 'Meesho'),
        ('MYNTRA', 'Myntra'),
        ('SNAPDEAL', 'Snapdeal'),
        ('OTHER', 'Other'),
    ]
    STATUS_CHOICES = [
        ('PENDING', 'Pending — not yet reflected in GST return'),
        ('FILED', 'Filed — reflected in GSTR-8 visible in 26AS'),
        ('CLAIMED', 'Claimed — offset in GSTR-3B'),
    ]

    marketplace = models.CharField(max_length=20, choices=MARKETPLACE_CHOICES, db_index=True)
    settlement_id = models.CharField(max_length=120, blank=True, db_index=True)
    period_year = models.IntegerField(db_index=True)
    period_month = models.IntegerField(db_index=True)
    taxable_turnover_paise = models.BigIntegerField(
        default=0, help_text='Net sales on which TCS was computed',
    )
    tcs_rate_bps = models.IntegerField(
        default=100, help_text='TCS rate in basis points (100 bps = 1%)',
    )
    tcs_amount_paise = models.BigIntegerField(
        default=0, help_text='Actual TCS deducted (from settlement report)',
    )
    marketplace_gstin = models.CharField(max_length=15, blank=True)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='PENDING', db_index=True)
    notes = models.TextField(blank=True)

    class Meta:
        app_label = 'nexus_finance'
        unique_together = ('tenant', 'marketplace', 'settlement_id', 'period_year', 'period_month')
        indexes = [
            models.Index(fields=['tenant', 'status']),
            models.Index(fields=['tenant', 'period_year', 'period_month']),
        ]

    def __str__(self):
        return (
            f'TCS {self.marketplace} {self.period_year}-{self.period_month:02d} '
            f'₹{self.tcs_amount_paise / 100:.2f} [{self.status}]'
        )


class EWayBill(NexusBaseModel):
    STATUS_CHOICES = [
        ('GENERATED', 'Generated'),
        ('CANCELLED', 'Cancelled'),
        ('EXPIRED', 'Expired'),
    ]
    order = models.ForeignKey(
        'nexus_orders.Order', on_delete=models.CASCADE,
        related_name='eway_bills',
    )
    ewb_number = models.CharField(max_length=20, blank=True, db_index=True)
    gstin_supplier = models.CharField(max_length=15)
    gstin_recipient = models.CharField(max_length=15, blank=True)
    document_number = models.CharField(max_length=50)  # invoice number
    document_date = models.DateField()
    total_value = models.BigIntegerField(help_text='In paise')
    hsn_code = models.CharField(max_length=8, blank=True)
    transport_mode = models.CharField(
        max_length=10,
        choices=[('1', 'Road'), ('2', 'Rail'), ('3', 'Air'), ('4', 'Ship')],
        default='1',
    )
    vehicle_number = models.CharField(max_length=20, blank=True)
    distance_km = models.IntegerField(default=0)
    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default='GENERATED', db_index=True)
    valid_upto = models.DateTimeField(null=True, blank=True)
    nic_response = models.JSONField(default=dict, help_text='Raw NIC API response')
    cancel_reason = models.CharField(max_length=255, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_finance'
        indexes = [
            models.Index(fields=['tenant', 'status', '-created_at']),
            models.Index(fields=['order']),
        ]

    def __str__(self):
        return f"EWB {self.ewb_number or 'PENDING'} for Order {self.order_id}"
