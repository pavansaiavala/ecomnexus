from django.db import models

from apps.nexus_core.models import NexusBaseModel


class MarketplaceOrder(NexusBaseModel):
    """
    Platform-fulfilled orders (FBA, Flipkart FF, Blinkit, Zepto, etc.).
    Completely separate from self-ship pipeline. Never appears in OMS Ongoing Orders.
    Tracked for analytics, fee calculation, and financial reconciliation.
    """
    PLATFORM_CHOICES = [
        ('AMAZON_IN', 'Amazon India'),
        ('AMAZON_AE', 'Amazon UAE'),
        ('FLIPKART', 'Flipkart'),
        ('BLINKIT', 'Blinkit'),
        ('ZEPTO', 'Zepto'),
        ('SWIGGY_INSTAMART', 'Swiggy Instamart'),
        ('BB_NOW', 'BB Now'),
        ('NOON', 'Noon'),
        ('TALABAT', 'Talabat'),
        ('CAREEM_NOW', 'Careem Now'),
    ]
    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('CONFIRMED', 'Confirmed'),
        ('SHIPPED', 'Shipped'),
        ('DELIVERED', 'Delivered'),
        ('CANCELLED', 'Cancelled'),
        ('RETURNED', 'Returned'),
    ]

    platform = models.CharField(max_length=30, choices=PLATFORM_CHOICES, db_index=True)
    external_order_id = models.CharField(max_length=100, db_index=True)
    sku = models.CharField(max_length=100)
    variant = models.ForeignKey(
        'nexus_products.ProductVariant', on_delete=models.SET_NULL,
        null=True, blank=True, related_name='marketplace_orders'
    )
    qty = models.IntegerField(default=1)
    selling_price_paise = models.BigIntegerField(default=0)
    commission_paise = models.BigIntegerField(default=0)
    fulfilment_fee_paise = models.BigIntegerField(default=0)
    storage_fee_paise = models.BigIntegerField(default=0)
    net_payout_paise = models.BigIntegerField(default=0)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    order_date = models.DateTimeField()

    class Meta:
        app_label = 'nexus_marketplace'
        ordering = ['-order_date']
        unique_together = ('tenant', 'platform', 'external_order_id')

    def __str__(self):
        return f"{self.platform} {self.external_order_id} ({self.status})"


class PlatformFee(NexusBaseModel):
    """Daily fee accrual per SKU per platform."""

    platform = models.CharField(max_length=30, choices=MarketplaceOrder.PLATFORM_CHOICES)
    sku = models.CharField(max_length=100)
    date = models.DateField()
    storage_fee_paise = models.BigIntegerField(default=0)
    positioning_fee_paise = models.BigIntegerField(default=0)
    other_fees_paise = models.BigIntegerField(default=0)

    class Meta:
        app_label = 'nexus_marketplace'
        unique_together = ('tenant', 'platform', 'sku', 'date')

    def __str__(self):
        total = self.storage_fee_paise + self.positioning_fee_paise + self.other_fees_paise
        return f"{self.platform} {self.sku} {self.date}: {total} paise fees"

    @property
    def total_fees_paise(self):
        return self.storage_fee_paise + self.positioning_fee_paise + self.other_fees_paise


class MarketplacePnL(NexusBaseModel):
    """True margin P&L per SKU per platform — calculated daily by Celery Beat."""

    PERIOD_CHOICES = [
        ('DAILY', 'Daily'),
        ('WEEKLY', 'Weekly'),
        ('MONTHLY', 'Monthly'),
    ]

    platform = models.CharField(max_length=30, choices=MarketplaceOrder.PLATFORM_CHOICES)
    sku = models.CharField(max_length=100)
    period = models.CharField(max_length=10, choices=PERIOD_CHOICES, default='DAILY')
    period_date = models.DateField()
    revenue_paise = models.BigIntegerField(default=0)
    cogs_paise = models.BigIntegerField(default=0)
    commission_paise = models.BigIntegerField(default=0)
    fulfilment_fee_paise = models.BigIntegerField(default=0)
    storage_fee_paise = models.BigIntegerField(default=0)
    inbound_cost_paise = models.BigIntegerField(default=0)
    return_cost_paise = models.BigIntegerField(default=0)
    true_margin_paise = models.BigIntegerField(default=0)
    true_margin_pct = models.DecimalField(max_digits=7, decimal_places=2, default=0)

    class Meta:
        app_label = 'nexus_marketplace'
        unique_together = ('tenant', 'platform', 'sku', 'period', 'period_date')
        ordering = ['-period_date']

    def __str__(self):
        return f"{self.platform} {self.sku} {self.period_date}: margin {self.true_margin_pct}%"
