"""
nexus_promotions/models.py
Coupon and promotion models for Nexus OMS.
"""

from django.contrib.postgres.fields import ArrayField
from django.db import models

from apps.nexus_core.models import NexusBaseModel


class CouponType(models.TextChoices):
    PERCENTAGE = 'PERCENTAGE', 'Percentage off'
    FIXED = 'FIXED', 'Fixed amount off'
    FREE_SHIPPING = 'FREE_SHIPPING', 'Free shipping'
    BUY_X_GET_Y = 'BUY_X_GET_Y', 'Buy X Get Y'


class Coupon(NexusBaseModel):
    """
    Represents a discount coupon/promo code for a tenant.
    Supports percentage, fixed, free-shipping and BXGY discount types.
    """

    code = models.CharField(max_length=50, db_index=True)
    name = models.CharField(max_length=200)
    coupon_type = models.CharField(
        max_length=20,
        choices=CouponType.choices,
        default=CouponType.PERCENTAGE,
    )
    # For PERCENTAGE: value = 20 means 20%. For FIXED: value = 50000 means ₹500.
    value = models.DecimalField(max_digits=10, decimal_places=2)

    # Minimum cart value required (in paise) to apply coupon
    min_order_value_paise = models.BigIntegerField(default=0)
    # Cap on discount amount for percentage coupons (paise). Null = no cap.
    max_discount_paise = models.BigIntegerField(null=True, blank=True)

    # ── Validity ────────────────────────────────────────────────────────────
    valid_from = models.DateTimeField()
    valid_until = models.DateTimeField()

    # ── Usage limits ────────────────────────────────────────────────────────
    max_uses_total = models.IntegerField(null=True, blank=True)
    max_uses_per_customer = models.IntegerField(default=1)
    times_used = models.IntegerField(default=0)  # atomic counter

    # ── Targeting ───────────────────────────────────────────────────────────
    applicable_products = models.ManyToManyField(
        'nexus_products.Product',
        blank=True,
        related_name='coupons',
    )
    applicable_categories = models.ManyToManyField(
        'nexus_products.ProductCategory',
        blank=True,
        related_name='coupons',
    )
    applicable_channels = ArrayField(
        models.CharField(max_length=30),
        default=list,
        blank=True,
    )
    applicable_customer_tiers = ArrayField(
        models.CharField(max_length=30),
        default=list,
        blank=True,
    )
    new_customers_only = models.BooleanField(default=False)

    # ── Stacking ────────────────────────────────────────────────────────────
    stackable = models.BooleanField(default=False)
    priority = models.IntegerField(
        default=100,
        help_text='Lower number = higher priority. Stackable coupons applied in ascending order.',
    )

    is_active = models.BooleanField(default=True)

    class Meta:
        app_label = 'nexus_promotions'
        unique_together = [('tenant', 'code')]
        ordering = ['priority', 'code']
        indexes = [
            models.Index(fields=['tenant', 'code']),
            models.Index(fields=['tenant', 'is_active', 'valid_from', 'valid_until']),
        ]

    def __str__(self):
        return f"{self.code} ({self.get_coupon_type_display()})"

    @property
    def is_expired(self):
        from django.utils import timezone
        return timezone.now() > self.valid_until

    @property
    def is_not_yet_valid(self):
        from django.utils import timezone
        return timezone.now() < self.valid_from


class CouponRedemption(NexusBaseModel):
    """
    Immutable record of every coupon redemption against an order.
    """

    coupon = models.ForeignKey(
        Coupon,
        on_delete=models.PROTECT,
        related_name='redemptions',
    )
    customer = models.ForeignKey(
        'nexus_customers.Customer',
        on_delete=models.PROTECT,
        related_name='coupon_redemptions',
    )
    order = models.ForeignKey(
        'nexus_orders.Order',
        on_delete=models.PROTECT,
        related_name='coupon_redemptions',
    )
    discount_applied_paise = models.BigIntegerField()
    redeemed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = 'nexus_promotions'
        ordering = ['-redeemed_at']
        indexes = [
            models.Index(fields=['coupon', 'customer']),
            models.Index(fields=['order']),
        ]

    def __str__(self):
        return (
            f"Redemption: {self.coupon.code} by {self.customer} "
            f"on order {self.order_id} — ₹{self.discount_applied_paise / 100:.2f}"
        )
