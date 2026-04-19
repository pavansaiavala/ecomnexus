from django.db import models

from apps.nexus_core.models import NexusBaseModel

# ─── Loyalty Engine ─────────────────────────────────────────

class LoyaltyProgram(NexusBaseModel):
    """One loyalty program per tenant. Configures points earning and redemption."""

    name = models.CharField(max_length=255)
    points_per_100_rupees = models.IntegerField(default=1)
    redemption_rate_paise_per_point = models.IntegerField(
        default=100, help_text='Value of 1 point in paise'
    )
    tiers_json = models.JSONField(
        default=list,
        help_text='List of {name, min_points, min_order_value_12m_paise, benefits} dicts',
    )
    is_active = models.BooleanField(default=True)
    # ENG-005: point expiry
    expiry_months = models.IntegerField(
        default=12,
        help_text='Months after which earned points expire (0 = never)',
    )
    # ENG-025: minimum points for a single redemption
    min_redemption = models.IntegerField(
        default=100,
        help_text='Minimum points required to redeem in one transaction',
    )

    class Meta:
        app_label = 'nexus_engagement'

    def __str__(self):
        return f"{self.name} ({'Active' if self.is_active else 'Inactive'})"


class CustomerLoyalty(NexusBaseModel):
    """Per-customer loyalty state — points balance, tier, lifetime earnings."""

    customer = models.OneToOneField(
        'nexus_customers.Customer', on_delete=models.CASCADE,
        related_name='loyalty',
    )
    program = models.ForeignKey(
        LoyaltyProgram, on_delete=models.CASCADE, related_name='members',
    )
    points_balance = models.IntegerField(default=0)
    tier = models.CharField(max_length=50, blank=True)
    lifetime_points = models.IntegerField(default=0)
    joined_at = models.DateTimeField(auto_now_add=True)
    tier_achieved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_engagement'

    def __str__(self):
        return f"{self.customer} — {self.points_balance} pts ({self.tier or 'No tier'})"


class LoyaltyTransaction(NexusBaseModel):
    """Every point earn/redeem/expire/bonus is an immutable transaction."""

    TYPE_CHOICES = [
        ('EARN', 'Earn'),
        ('REDEEM', 'Redeem'),
        ('EXPIRE', 'Expire'),
        ('BONUS', 'Bonus'),
    ]

    customer = models.ForeignKey(
        'nexus_customers.Customer', on_delete=models.CASCADE,
        related_name='loyalty_transactions',
    )
    points = models.IntegerField()
    type = models.CharField(max_length=10, choices=TYPE_CHOICES)
    order_id = models.UUIDField(null=True, blank=True, db_index=True)
    reference = models.CharField(max_length=255, blank=True)
    # ENG-005: expiry tracking
    expires_at = models.DateTimeField(
        null=True, blank=True, db_index=True,
        help_text='Populated for EARN transactions; null = no expiry',
    )

    class Meta:
        app_label = 'nexus_engagement'
        ordering = ['-created_at']

    def __str__(self):
        sign = '+' if self.type in ('EARN', 'BONUS') else '-'
        return f"{sign}{self.points} pts ({self.type})"


# ─── Loyalty Tier Change Log (ENG-004) ──────────────────────

class LoyaltyTierChange(NexusBaseModel):
    """Immutable log of every tier upgrade/downgrade per customer."""

    customer = models.ForeignKey(
        'nexus_customers.Customer', on_delete=models.CASCADE,
        related_name='tier_changes',
    )
    from_tier = models.CharField(max_length=50, blank=True)
    to_tier = models.CharField(max_length=50, blank=True)
    reason = models.CharField(
        max_length=50,
        choices=[('UPGRADE', 'Upgrade'), ('DOWNGRADE', 'Downgrade'), ('INITIAL', 'Initial')],
        default='UPGRADE',
    )
    trailing_12m_order_value_paise = models.BigIntegerField(default=0)

    class Meta:
        app_label = 'nexus_engagement'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.customer} {self.from_tier or 'None'} → {self.to_tier or 'None'} ({self.reason})"


# ─── Campaigns ──────────────────────────────────────────────

class Campaign(NexusBaseModel):
    """Marketing campaign with targeting, scheduling, and attribution tracking."""

    STATUS_CHOICES = [
        ('DRAFT', 'Draft'),
        ('SCHEDULED', 'Scheduled'),
        ('SENDING', 'Sending'),
        ('SENT', 'Sent'),
        ('PAUSED', 'Paused'),
        ('CANCELLED', 'Cancelled'),
    ]
    CHANNEL_CHOICES = [
        ('EMAIL', 'Email'),
        ('SMS', 'SMS'),
        ('WHATSAPP', 'WhatsApp'),
        ('PUSH', 'Push Notification'),
    ]

    name = models.CharField(max_length=255)
    target_segment = models.ForeignKey(
        'nexus_customers.CustomerSegment', on_delete=models.SET_NULL,
        null=True, blank=True, related_name='campaigns',
    )
    channel = models.CharField(max_length=10, choices=CHANNEL_CHOICES)
    subject = models.CharField(max_length=500, blank=True)
    message_template = models.TextField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='DRAFT')
    scheduled_at = models.DateTimeField(null=True, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    sent_count = models.IntegerField(default=0)
    open_count = models.IntegerField(default=0)
    click_count = models.IntegerField(default=0)
    conversion_count = models.IntegerField(default=0)
    revenue_attributed_paise = models.BigIntegerField(default=0)

    class Meta:
        app_label = 'nexus_engagement'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.name} ({self.status})"

    @property
    def open_rate(self):
        return (self.open_count / self.sent_count * 100) if self.sent_count > 0 else 0

    @property
    def click_rate(self):
        return (self.click_count / self.sent_count * 100) if self.sent_count > 0 else 0

    @property
    def conversion_rate(self):
        return (self.conversion_count / self.sent_count * 100) if self.sent_count > 0 else 0


# ─── Automation Flows ───────────────────────────────────────

class AutomationFlow(NexusBaseModel):
    """Event-triggered multi-step automation with delay + action chains."""

    TRIGGER_CHOICES = [
        ('CART_ABANDONED', 'Cart Abandoned'),
        ('ORDER_DELIVERED', 'Order Delivered'),
        ('INACTIVE_30D', 'Inactive 30 Days'),
        ('INACTIVE_60D', 'Inactive 60 Days'),
        ('BIRTHDAY', 'Birthday'),
        ('FIRST_PURCHASE', 'First Purchase'),
        ('REPEAT_PURCHASE', 'Repeat Purchase'),
        ('REVIEW_REQUEST', 'Review Request'),
        ('WIN_BACK', 'Win Back'),
        ('LOYALTY_TIER_UP', 'Loyalty Tier Upgrade'),
    ]

    name = models.CharField(max_length=255)
    trigger_event = models.CharField(max_length=30, choices=TRIGGER_CHOICES)
    steps_json = models.JSONField(
        default=list,
        help_text='List of {delay_hours, action, channel, template_id} dicts',
    )
    is_active = models.BooleanField(default=False)
    total_triggered = models.IntegerField(default=0)
    total_completed = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_engagement'
        unique_together = ('tenant', 'trigger_event')

    def __str__(self):
        status = 'ON' if self.is_active else 'OFF'
        return f"{self.name} [{self.trigger_event}] ({status})"


# ─── Referral ───────────────────────────────────────────────

class ReferralCode(NexusBaseModel):
    """Per-customer referral code with usage and reward tracking."""

    customer = models.OneToOneField(
        'nexus_customers.Customer', on_delete=models.CASCADE,
        related_name='referral_code',
    )
    code = models.CharField(max_length=20, db_index=True)
    uses_count = models.IntegerField(default=0)
    total_reward_paise_given = models.BigIntegerField(default=0)

    class Meta:
        app_label = 'nexus_engagement'
        unique_together = ('tenant', 'code')

    def __str__(self):
        return f"{self.code} ({self.uses_count} uses)"
