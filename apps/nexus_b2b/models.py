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
