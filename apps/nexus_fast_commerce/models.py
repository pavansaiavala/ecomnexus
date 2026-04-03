from django.db import models

from apps.nexus_core.models import NexusBaseModel


class HyperlocalZone(NexusBaseModel):
    """Delivery zone for quick commerce — defines coverage area."""

    name = models.CharField(max_length=255)
    dark_store = models.CharField(max_length=100)
    pincodes = models.JSONField(default=list, help_text='List of serviceable pincodes')
    radius_km = models.DecimalField(max_digits=5, decimal_places=2, default=5)
    is_active = models.BooleanField(default=True)
    max_delivery_minutes = models.IntegerField(default=30)

    class Meta:
        app_label = 'nexus_fast_commerce'
        unique_together = ('tenant', 'name')

    def __str__(self):
        return f"{self.name} ({self.dark_store}) — {self.max_delivery_minutes}min"


class DeliverySlot(NexusBaseModel):
    """Bookable delivery time slot."""

    zone = models.ForeignKey(HyperlocalZone, on_delete=models.CASCADE, related_name='slots')
    date = models.DateField()
    start_time = models.TimeField()
    end_time = models.TimeField()
    max_orders = models.IntegerField(default=50)
    booked_count = models.IntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        app_label = 'nexus_fast_commerce'
        unique_together = ('tenant', 'zone', 'date', 'start_time')
        ordering = ['date', 'start_time']

    def __str__(self):
        return f"{self.zone.name} {self.date} {self.start_time}-{self.end_time}"

    @property
    def available_slots(self):
        return max(0, self.max_orders - self.booked_count)

    @property
    def is_full(self):
        return self.booked_count >= self.max_orders


class DarkStore(NexusBaseModel):
    """Dark store / micro-fulfilment centre for fast commerce."""

    name = models.CharField(max_length=255)
    code = models.CharField(max_length=20)
    address = models.TextField()
    city = models.CharField(max_length=100)
    pincode = models.CharField(max_length=10)
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    is_active = models.BooleanField(default=True)
    operating_hours_json = models.JSONField(
        default=dict, help_text='{"mon": {"open": "06:00", "close": "23:00"}, ...}'
    )
    max_concurrent_orders = models.IntegerField(default=100)
    current_order_count = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_fast_commerce'
        unique_together = ('tenant', 'code')

    def __str__(self):
        return f"{self.name} ({self.code})"


class DarkStoreInventory(NexusBaseModel):
    """Per-SKU inventory at each dark store."""

    dark_store = models.ForeignKey(DarkStore, on_delete=models.CASCADE, related_name='inventory')
    product = models.ForeignKey(
        'nexus_products.Product', on_delete=models.CASCADE, related_name='dark_store_inventory',
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant', on_delete=models.SET_NULL,
        null=True, blank=True, related_name='dark_store_inventory',
    )
    quantity = models.IntegerField(default=0)
    reorder_point = models.IntegerField(default=5)
    max_stock = models.IntegerField(default=50)

    class Meta:
        app_label = 'nexus_fast_commerce'
        unique_together = ('tenant', 'dark_store', 'product', 'variant')

    def __str__(self):
        return f"{self.dark_store.code} — {self.product.sku}: {self.quantity}"
