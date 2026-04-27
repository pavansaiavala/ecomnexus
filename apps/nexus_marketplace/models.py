from django.conf import settings
from django.db import models

from apps.nexus_core.models import NexusBaseModel


class ChannelSkuMapping(NexusBaseModel):
    """
    Maps a nexus_products.Product/Variant to a platform's listing ID.
    Required for inventory push and order attribution.
    One row per (product, variant, platform).
    """
    PLATFORM_CHOICES = [
        ('AMAZON_IN', 'Amazon India'),
        ('AMAZON_AE', 'Amazon UAE'),
        ('FLIPKART', 'Flipkart'),
        ('MEESHO', 'Meesho'),
        ('JIOMART', 'JioMart'),
        ('MYNTRA', 'Myntra'),
        ('EBAY', 'eBay'),
        ('META', 'Meta Commerce'),
        ('BLINKIT', 'Blinkit'),
        ('ZEPTO', 'Zepto'),
        ('SWIGGY_INSTAMART', 'Swiggy Instamart'),
        ('BB_NOW', 'BB Now'),
        ('NOON', 'Noon'),
        ('TALABAT', 'Talabat'),
        ('CAREEM_NOW', 'Careem Now'),
        ('SHOPIFY', 'Shopify'),
        ('WIX', 'Wix'),
        ('DUKAAN', 'Dukaan'),
        ('HOSTINGER', 'Hostinger'),
        ('WEBSITE', 'Website'),
    ]

    product = models.ForeignKey(
        'nexus_products.Product', on_delete=models.CASCADE,
        related_name='channel_sku_mappings',
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant', on_delete=models.SET_NULL,
        null=True, blank=True, related_name='channel_sku_mappings',
    )
    platform = models.CharField(max_length=30, choices=PLATFORM_CHOICES, db_index=True)
    platform_listing_id = models.CharField(
        max_length=255,
        help_text='ASIN for Amazon, product_id for Shopify, listing_id for Flipkart',
    )
    platform_sku = models.CharField(max_length=100, blank=True)
    is_active = models.BooleanField(default=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)
    sync_enabled = models.BooleanField(default=True, help_text='Push inventory updates to this mapping')

    class Meta:
        app_label = 'nexus_marketplace'
        unique_together = ('tenant', 'product', 'variant', 'platform')
        indexes = [
            models.Index(fields=['tenant', 'platform', 'is_active']),
            models.Index(fields=['tenant', 'platform_listing_id']),
        ]

    def __str__(self):
        sku = self.variant.sku if self.variant else self.product.sku
        return f'{sku} → {self.platform}:{self.platform_listing_id}'


class ChannelHealth(NexusBaseModel):
    """
    Records health check results per platform per tenant.
    Updated by the 5-minute channel health monitor task.
    """
    STATUS_CHOICES = [
        ('HEALTHY', 'Healthy'),
        ('DEGRADED', 'Degraded — partial functionality'),
        ('DOWN', 'Down — no connectivity'),
        ('UNKNOWN', 'Unknown — not yet checked'),
    ]

    platform = models.CharField(max_length=30)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='UNKNOWN')
    last_checked_at = models.DateTimeField(null=True, blank=True)
    response_ms = models.IntegerField(default=0, help_text='Ping response time in ms')
    error_message = models.TextField(blank=True)
    consecutive_failures = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_marketplace'
        unique_together = ('tenant', 'platform')

    def __str__(self):
        return f'{self.platform} — {self.status}'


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
        ('MEESHO', 'Meesho'),
        ('JIOMART', 'JioMart'),
        ('MYNTRA', 'Myntra'),
        ('EBAY', 'eBay'),
        ('META', 'Meta Commerce'),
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


class MarketplaceSyncLog(NexusBaseModel):
    """Records each product sync run (push or pull) per platform per tenant."""

    DIRECTION_CHOICES = [
        ('PUSH', 'Push to platform'),
        ('PULL', 'Pull from platform'),
        ('BOTH', 'Bidirectional'),
    ]
    STATUS_CHOICES = [
        ('SUCCESS', 'Success'),
        ('PARTIAL', 'Partial'),
        ('FAILED', 'Failed'),
        ('RUNNING', 'Running'),
    ]

    platform = models.CharField(max_length=30)
    direction = models.CharField(max_length=10, choices=DIRECTION_CHOICES)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='RUNNING')
    started_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    total_items = models.IntegerField(default=0)
    success_count = models.IntegerField(default=0)
    error_count = models.IntegerField(default=0)
    error_details = models.JSONField(default=list)
    triggered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name='+',
    )

    class Meta:
        app_label = 'nexus_marketplace'
        ordering = ['-started_at']

    def __str__(self):
        return f"{self.platform} {self.direction} {self.status} @ {self.started_at}"
