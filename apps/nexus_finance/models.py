from django.db import models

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
    irn = models.CharField(max_length=100, blank=True, help_text='E-invoice IRN')
    is_cancelled = models.BooleanField(default=False)
    reverse_charge = models.BooleanField(default=False)
    tax_exempt = models.BooleanField(default=False)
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
