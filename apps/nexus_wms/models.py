from django.conf import settings
from django.db import models

from apps.nexus_core.models import NexusBaseModel


class WarehouseZone(NexusBaseModel):
    ZONE_TYPE_CHOICES = [
        ('RECEIVE', 'Receive'),
        ('STORAGE', 'Storage'),
        ('PACK', 'Pack'),
        ('DISPATCH', 'Dispatch'),
        ('RETURN', 'Return'),
    ]

    warehouse = models.CharField(max_length=100)
    name = models.CharField(max_length=255)
    zone_type = models.CharField(max_length=10, choices=ZONE_TYPE_CHOICES)
    is_active = models.BooleanField(default=True)
    temperature_controlled = models.BooleanField(default=False)

    class Meta:
        app_label = 'nexus_wms'
        unique_together = ('tenant', 'warehouse', 'name')

    def __str__(self):
        return f"{self.warehouse} / {self.name} ({self.zone_type})"


class BinLocation(NexusBaseModel):
    zone = models.ForeignKey(WarehouseZone, on_delete=models.CASCADE, related_name='bins')
    code = models.CharField(max_length=50)
    row = models.CharField(max_length=10)
    shelf = models.CharField(max_length=10)
    position = models.CharField(max_length=10)
    max_capacity_units = models.IntegerField(default=100)
    current_sku_count = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_wms'
        unique_together = ('tenant', 'zone', 'code')

    def __str__(self):
        return f"{self.code} ({self.row}-{self.shelf}-{self.position})"


class PickTask(NexusBaseModel):
    STATUS_CHOICES = [
        ('ASSIGNED', 'Assigned'),
        ('IN_PROGRESS', 'In Progress'),
        ('COMPLETED', 'Completed'),
    ]

    order_id = models.UUIDField(db_index=True)
    operator = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL,
        null=True, blank=True, related_name='pick_tasks',
    )
    bin_locations_json = models.JSONField(default=list)
    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default='ASSIGNED')
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_wms'
        ordering = ['-created_at']

    def __str__(self):
        return f"Pick {str(self.order_id)[:8]} ({self.status})"


class CycleCount(NexusBaseModel):
    STATUS_CHOICES = [
        ('PLANNED', 'Planned'),
        ('IN_PROGRESS', 'In Progress'),
        ('COMPLETED', 'Completed'),
    ]

    warehouse = models.CharField(max_length=100)
    initiated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL,
        null=True, blank=True, related_name='cycle_counts',
    )
    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default='PLANNED')
    discrepancies_json = models.JSONField(default=list)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_wms'

    def __str__(self):
        return f"CycleCount {self.warehouse} ({self.status})"
