from django.db import models

from apps.nexus_core.models import NexusBaseModel


class Customer(NexusBaseModel):
    RFM_SEGMENT_CHOICES = [
        ('CHAMPION', 'Champion'),
        ('LOYAL', 'Loyal'),
        ('POTENTIAL', 'Potential'),
        ('AT_RISK', 'At Risk'),
        ('LOST', 'Lost'),
        ('NEW', 'New'),
    ]
    SOURCE_CHANNEL_CHOICES = [
        ('WEBSITE', 'Website'),
        ('APP', 'App'),
        ('WHATSAPP', 'WhatsApp'),
        ('POS', 'POS'),
        ('MARKETPLACE', 'Marketplace'),
        ('MANUAL', 'Manual'),
    ]

    phone = models.CharField(max_length=20, db_index=True)
    email = models.EmailField(blank=True)
    name = models.CharField(max_length=255)
    rfm_score = models.IntegerField(default=0)
    rfm_segment = models.CharField(
        max_length=20, choices=RFM_SEGMENT_CHOICES, default='NEW'
    )
    cod_refused_count = models.IntegerField(default=0)
    cod_rto_count = models.IntegerField(default=0)
    lifetime_value = models.BigIntegerField(default=0, help_text='Lifetime value in paise')
    first_order_at = models.DateTimeField(null=True, blank=True)
    last_order_at = models.DateTimeField(null=True, blank=True)
    source_channel = models.CharField(
        max_length=20, choices=SOURCE_CHANNEL_CHOICES, default='WEBSITE'
    )

    class Meta:
        app_label = 'nexus_customers'
        unique_together = ('tenant', 'phone')

    def __str__(self):
        return f"{self.name} ({self.phone})"


class CustomerAddress(NexusBaseModel):
    LABEL_CHOICES = [
        ('HOME', 'Home'),
        ('WORK', 'Work'),
        ('OTHER', 'Other'),
    ]

    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, related_name='addresses')
    line1 = models.CharField(max_length=500)
    line2 = models.CharField(max_length=500, blank=True)
    city = models.CharField(max_length=100)
    state = models.CharField(max_length=100)
    pincode = models.CharField(max_length=10)
    country = models.CharField(max_length=50, default='IN')
    is_default = models.BooleanField(default=False)
    label = models.CharField(max_length=10, choices=LABEL_CHOICES, default='HOME')

    class Meta:
        app_label = 'nexus_customers'
        verbose_name_plural = 'Customer Addresses'

    def __str__(self):
        return f"{self.label}: {self.line1}, {self.city} {self.pincode}"


class CustomerSegment(NexusBaseModel):
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    rules_json = models.JSONField(default=dict)
    member_count = models.IntegerField(default=0)
    last_computed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_customers'
        unique_together = ('tenant', 'name')

    def __str__(self):
        return f"{self.name} ({self.member_count} members)"
