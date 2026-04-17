from django.conf import settings
from django.db import models, IntegrityError
from apps.nexus_core.models import NexusBaseModel


class Vendor(NexusBaseModel):
    """
    Vendor/supplier entity. Requires KYC approval before POs can be raised.
    Vendors have portal access (separate from ops staff).
    """
    KYC_STATUS_CHOICES = [
        ('PENDING',            'Pending'),
        ('DOCUMENT_SUBMITTED', 'Documents Submitted'),
        ('UNDER_REVIEW',       'Under Review'),
        ('APPROVED',           'Approved'),
        ('REJECTED',           'Rejected'),
        ('SUSPENDED',          'Suspended'),
    ]
    PAYMENT_TERMS_CHOICES = [
        ('IMMEDIATE', 'On Delivery'),
        ('NET7',      'Net 7'),
        ('NET15',     'Net 15'),
        ('NET30',     'Net 30'),
        ('NET45',     'Net 45'),
        ('NET60',     'Net 60'),
    ]

    # Identity
    name         = models.CharField(max_length=255)
    code         = models.CharField(max_length=50, db_index=True)
    legal_name   = models.CharField(max_length=255, blank=True)
    business_type = models.CharField(max_length=50, blank=True,
        help_text='MANUFACTURER, DISTRIBUTOR, WHOLESALER, etc.')

    # Contact
    primary_contact_name  = models.CharField(max_length=255, blank=True)
    primary_contact_phone = models.CharField(max_length=20, blank=True)
    primary_contact_email = models.EmailField(blank=True)

    # Compliance
    gstin        = models.CharField(max_length=15, blank=True)
    pan          = models.CharField(max_length=10, blank=True)
    kyc_status   = models.CharField(max_length=25, choices=KYC_STATUS_CHOICES, default='PENDING', db_index=True)
    kyc_reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='reviewed_vendors',
    )
    kyc_reviewed_at = models.DateTimeField(null=True, blank=True)
    kyc_notes       = models.TextField(blank=True)

    # Banking
    bank_name            = models.CharField(max_length=100, blank=True)
    bank_account_number  = models.CharField(max_length=30, blank=True)
    bank_ifsc            = models.CharField(max_length=15, blank=True)
    bank_account_name    = models.CharField(max_length=255, blank=True)

    # Commercial terms
    payment_terms     = models.CharField(max_length=10, choices=PAYMENT_TERMS_CHOICES, default='NET30')
    credit_period_days = models.IntegerField(default=30)
    advance_pct       = models.DecimalField(max_digits=5, decimal_places=2, default=0,
        help_text='% advance required on PO confirmation')

    # Address
    address_json = models.JSONField(default=dict)

    # Performance
    performance_rating     = models.DecimalField(max_digits=4, decimal_places=2, default=0,
        help_text='Composite weighted rating 0-5')
    performance_rated_at   = models.DateTimeField(null=True, blank=True)
    on_time_delivery_rate  = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    quality_acceptance_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    fill_rate              = models.DecimalField(max_digits=5, decimal_places=2, default=0)

    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        app_label = 'nexus_vendors'
        unique_together = ('tenant', 'code')
        indexes = [
            models.Index(fields=['tenant', 'kyc_status']),
            models.Index(fields=['tenant', 'is_active']),
        ]

    def __str__(self):
        return f'{self.code} — {self.name} ({self.kyc_status})'


class VendorDocument(NexusBaseModel):
    """KYC documents uploaded by vendor during onboarding."""
    DOC_TYPE_CHOICES = [
        ('GST_CERTIFICATE',   'GST Certificate'),
        ('PAN_CARD',          'PAN Card'),
        ('BANK_STATEMENT',    'Bank Statement'),
        ('INCORPORATION_CERT', 'Incorporation Certificate'),
        ('CANCELLED_CHEQUE',  'Cancelled Cheque'),
        ('OTHER',             'Other'),
    ]
    STATUS_CHOICES = [
        ('PENDING',  'Pending Review'),
        ('APPROVED', 'Approved'),
        ('REJECTED', 'Rejected'),
    ]

    vendor      = models.ForeignKey(Vendor, on_delete=models.CASCADE, related_name='documents')
    doc_type    = models.CharField(max_length=25, choices=DOC_TYPE_CHOICES)
    file_url    = models.URLField(max_length=1000)
    file_name   = models.CharField(max_length=255, blank=True)
    status      = models.CharField(max_length=10, choices=STATUS_CHOICES, default='PENDING')
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='reviewed_vendor_docs',
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    notes       = models.TextField(blank=True)

    class Meta:
        app_label = 'nexus_vendors'

    def __str__(self):
        return f'{self.vendor.code} — {self.doc_type} ({self.status})'


class VendorProduct(NexusBaseModel):
    """
    Vendor-submitted product. Requires admin approval before it is mapped
    to a nexus_products.Product and becomes orderable.
    """
    APPROVAL_STATUS_CHOICES = [
        ('PENDING',  'Pending Review'),
        ('APPROVED', 'Approved'),
        ('REJECTED', 'Rejected'),
    ]

    vendor          = models.ForeignKey(Vendor, on_delete=models.CASCADE, related_name='vendor_products')
    vendor_sku      = models.CharField(max_length=100)
    vendor_name     = models.CharField(max_length=500)
    description     = models.TextField(blank=True)
    hsn_code        = models.CharField(max_length=20, blank=True)
    unit_cost_paise = models.BigIntegerField(default=0)
    moq             = models.IntegerField(default=1, help_text='Minimum order quantity')
    lead_time_days  = models.IntegerField(default=7)
    mapped_product  = models.ForeignKey(
        'nexus_products.Product', null=True, blank=True,
        on_delete=models.SET_NULL, related_name='vendor_products',
    )
    approval_status = models.CharField(max_length=10, choices=APPROVAL_STATUS_CHOICES, default='PENDING')
    approved_by     = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='approved_vendor_products',
    )
    images_json = models.JSONField(default=list)

    class Meta:
        app_label = 'nexus_vendors'
        unique_together = ('tenant', 'vendor', 'vendor_sku')

    def __str__(self):
        return f'{self.vendor.code}/{self.vendor_sku} → {self.approval_status}'


class PurchaseOrder(NexusBaseModel):
    """
    Purchase Order raised against a vendor.
    Created manually or automatically by inventory reorder rules (Phase 4 auto_po_stub).
    """
    STATUS_CHOICES = [
        ('DRAFT',              'Draft'),
        ('CONFIRMED',          'Confirmed'),
        ('DISPATCHED',         'Dispatched by Vendor'),
        ('PARTIALLY_RECEIVED', 'Partially Received'),
        ('RECEIVED',           'Fully Received'),
        ('INVOICED',           'Invoice Received'),
        ('CLOSED',             'Closed'),
        ('CANCELLED',          'Cancelled'),
    ]

    vendor       = models.ForeignKey(Vendor, on_delete=models.PROTECT, related_name='purchase_orders')
    po_number    = models.CharField(max_length=50, db_index=True)
    status       = models.CharField(max_length=25, choices=STATUS_CHOICES, default='DRAFT')
    warehouse_id = models.CharField(max_length=100, default='DEFAULT')
    expected_delivery_date = models.DateField(null=True, blank=True)
    total_paise  = models.BigIntegerField(default=0)
    notes        = models.TextField(blank=True)
    auto_generated = models.BooleanField(default=False, help_text='Created by reorder rule')
    reorder_rule_id = models.UUIDField(null=True, blank=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    dispatched_at = models.DateTimeField(null=True, blank=True)
    received_at  = models.DateTimeField(null=True, blank=True)
    closed_at    = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_vendors'
        unique_together = ('tenant', 'po_number')
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'status']),
            models.Index(fields=['tenant', 'vendor', 'status']),
        ]

    def calculate_total(self):
        self.total_paise = sum(
            li.unit_cost_paise * li.ordered_qty
            for li in self.line_items.filter(is_deleted=False)
        )
        self.save(update_fields=['total_paise', 'updated_at'])

    def __str__(self):
        return f'PO {self.po_number} — {self.vendor.name} ({self.status})'


class PurchaseOrderLineItem(NexusBaseModel):
    purchase_order = models.ForeignKey(PurchaseOrder, on_delete=models.CASCADE, related_name='line_items')
    product        = models.ForeignKey('nexus_products.Product', on_delete=models.PROTECT, related_name='po_lines')
    variant        = models.ForeignKey('nexus_products.ProductVariant', on_delete=models.SET_NULL,
                                        null=True, blank=True, related_name='po_lines')
    sku            = models.CharField(max_length=100)
    ordered_qty    = models.IntegerField()
    received_qty   = models.IntegerField(default=0)
    rejected_qty   = models.IntegerField(default=0)
    invoiced_qty   = models.IntegerField(default=0)
    unit_cost_paise = models.BigIntegerField()
    hsn_code       = models.CharField(max_length=20, blank=True)

    @property
    def pending_qty(self):
        return self.ordered_qty - self.received_qty - self.rejected_qty

    class Meta:
        app_label = 'nexus_vendors'

    def __str__(self):
        return f'{self.sku} x{self.ordered_qty} (PO {self.purchase_order.po_number})'


class GRN(NexusBaseModel):
    """Goods Receipt Note — records actual delivery vs PO."""
    STATUS_CHOICES = [
        ('PENDING',   'Pending'),
        ('COMPLETED', 'Completed'),
        ('DISPUTED',  'Disputed'),
    ]

    purchase_order = models.ForeignKey(PurchaseOrder, on_delete=models.CASCADE, related_name='grns')
    grn_number     = models.CharField(max_length=50, db_index=True)
    status         = models.CharField(max_length=15, choices=STATUS_CHOICES, default='PENDING')
    received_by    = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL,
                                        null=True, related_name='received_grns')
    notes          = models.TextField(blank=True)
    received_at    = models.DateTimeField(null=True, blank=True)
    wms_grn_id = models.CharField(
        max_length=36, blank=True, db_index=True,
        help_text='UUID of the nexus_wms.GRN that triggered this vendor GRN (if auto-created)',
    )

    class Meta:
        app_label = 'nexus_vendors'
        unique_together = ('tenant', 'grn_number')

    def __str__(self):
        return f'GRN {self.grn_number} ({self.status})'


class GRNLineItem(NexusBaseModel):
    grn            = models.ForeignKey(GRN, on_delete=models.CASCADE, related_name='line_items')
    po_line        = models.ForeignKey(PurchaseOrderLineItem, on_delete=models.CASCADE, related_name='grn_lines')
    received_qty   = models.IntegerField(default=0)
    rejected_qty   = models.IntegerField(default=0)
    qc_result      = models.CharField(max_length=10, choices=[('ACCEPTED','Accepted'),('REJECTED','Rejected'),('PARTIAL','Partial')], default='ACCEPTED')
    qc_notes       = models.TextField(blank=True)
    unit_cost_paise = models.BigIntegerField()

    class Meta:
        app_label = 'nexus_vendors'


class VendorInvoice(NexusBaseModel):
    """Vendor invoice raised against a PO. Used for 3-way match."""
    STATUS_CHOICES = [
        ('RECEIVED', 'Received'), ('UNDER_REVIEW', 'Under Review'),
        ('APPROVED', 'Approved'), ('DISPUTED', 'Disputed'),
        ('PAID', 'Paid'), ('CANCELLED', 'Cancelled'),
    ]

    MATCH_STATUS_CHOICES = [
        ('PENDING',     'Pending Match'),
        ('PENDING_GRN', 'Awaiting GRN Completion'),
        ('MATCHED',     '3-Way Match Passed'),
        ('DISCREPANCY', '3-Way Match Discrepancy'),
    ]

    vendor          = models.ForeignKey(Vendor, on_delete=models.PROTECT, related_name='invoices')
    purchase_order  = models.ForeignKey(PurchaseOrder, on_delete=models.SET_NULL, null=True, blank=True, related_name='vendor_invoices')
    invoice_number  = models.CharField(max_length=100)
    invoice_date    = models.DateField()
    total_paise     = models.BigIntegerField()
    tax_paise       = models.BigIntegerField(default=0)
    status          = models.CharField(max_length=15, choices=STATUS_CHOICES, default='RECEIVED')
    due_date        = models.DateField(null=True, blank=True)
    paid_at         = models.DateTimeField(null=True, blank=True)
    payment_ref     = models.CharField(max_length=100, blank=True)

    # 3-way match fields
    match_status       = models.CharField(max_length=15, choices=MATCH_STATUS_CHOICES, default='PENDING', db_index=True)
    matched_at         = models.DateTimeField(null=True, blank=True)
    discrepancy_paise  = models.BigIntegerField(default=0)
    match_notes        = models.TextField(blank=True)

    @property
    def invoice_amount_paise(self):
        """Total invoice amount including tax for 3-way match calculations."""
        return self.total_paise + self.tax_paise

    class Meta:
        app_label = 'nexus_vendors'
        unique_together = ('tenant', 'vendor', 'invoice_number')

    def __str__(self):
        return f'VendorInvoice {self.invoice_number} — {self.vendor.name}'


class VendorFinancialLedger(NexusBaseModel):
    """Immutable financial ledger per vendor. Pattern: identical to B2BCreditLedger."""
    ENTRY_TYPE_CHOICES = [
        ('PO_DEBIT',      'PO Raised — Amount Payable'),
        ('GRN_ADJUST',    'GRN Received — Amount Finalised'),
        ('INVOICE_APPROVED', 'Invoice Approved for Payment'),
        ('PAYMENT',       'Payment Made to Vendor'),
        ('CREDIT_NOTE',   'Credit Note from Vendor'),
        ('DEBIT_NOTE',    'Debit Note — short/damaged goods'),
        ('ADVANCE',       'Advance Payment'),
    ]

    vendor       = models.ForeignKey(Vendor, on_delete=models.CASCADE, related_name='financial_ledger')
    entry_type   = models.CharField(max_length=20, choices=ENTRY_TYPE_CHOICES)
    amount_paise = models.BigIntegerField()
    balance_after_paise = models.BigIntegerField()
    reference_type = models.CharField(max_length=20, choices=[('PO','PO'),('GRN','GRN'),('INVOICE','Invoice'),('PAYMENT','Payment'),('MANUAL','Manual')])
    reference_id = models.CharField(max_length=36)
    notes        = models.TextField(blank=True)

    class Meta:
        app_label = 'nexus_vendors'
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'vendor', 'created_at'])]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise IntegrityError('VendorFinancialLedger entries are immutable.')
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise IntegrityError('VendorFinancialLedger entries cannot be deleted.')

    def __str__(self):
        return f'{self.entry_type}: {self.amount_paise}p'


class VendorPerformanceRating(NexusBaseModel):
    """Nightly snapshot of computed performance metrics per vendor."""
    vendor               = models.ForeignKey(Vendor, on_delete=models.CASCADE, related_name='performance_snapshots')
    rating_date          = models.DateField(db_index=True)
    composite_score      = models.DecimalField(max_digits=4, decimal_places=2)
    on_time_rate         = models.DecimalField(max_digits=5, decimal_places=2)
    quality_rate         = models.DecimalField(max_digits=5, decimal_places=2)
    fill_rate            = models.DecimalField(max_digits=5, decimal_places=2)
    communication_score  = models.DecimalField(max_digits=5, decimal_places=2, default=5)
    pos_evaluated        = models.IntegerField(default=0)
    grns_evaluated       = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_vendors'
        unique_together = ('tenant', 'vendor', 'rating_date')
        ordering = ['-rating_date']

    def __str__(self):
        return f'{self.vendor.code} {self.rating_date}: {self.composite_score}/5'
