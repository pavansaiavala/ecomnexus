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


class Wave(NexusBaseModel):
    """Batch-pick wave. Groups up to 50 orders for simultaneous picking."""

    STATUS_CHOICES = [
        ('OPEN', 'Open'),
        ('PICKING', 'Picking'),
        ('PACKING', 'Packing'),
        ('DISPATCHED', 'Dispatched'),
        ('CANCELLED', 'Cancelled'),
    ]

    warehouse = models.ForeignKey(
        'nexus_wms.Warehouse',
        on_delete=models.CASCADE,
        related_name='waves',
        null=True,
        blank=True,
    )
    priority = models.CharField(max_length=20, default='NORMAL', db_index=True)
    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default='OPEN', db_index=True)
    order_count = models.IntegerField(default=0)
    planned_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_wms'
        indexes = [models.Index(fields=['tenant', 'status', '-planned_at'])]

    def __str__(self):
        return f"Wave {str(self.id)[:8]} ({self.status})"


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

    # ── Phase 6 additions ─────────────────────────────────────────────
    TASK_TYPE_CHOICES = [
        ('SINGLE', 'Single Order'), ('BATCH', 'Batch Wave'),
        ('ZONE', 'Zone Pick'), ('CLUSTER', 'Cluster Pick'),
    ]
    PICK_PRIORITY_CHOICES = [('LOW', 'Low'), ('NORMAL', 'Normal'), ('HIGH', 'High')]

    wave = models.ForeignKey(
        'nexus_wms.Wave',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='pick_tasks',
    )
    task_type = models.CharField(max_length=10, choices=TASK_TYPE_CHOICES, default='SINGLE')
    pick_priority = models.CharField(max_length=10, choices=PICK_PRIORITY_CHOICES, default='NORMAL')
    packing_station = models.ForeignKey(
        'nexus_wms.PackingStation', null=True, blank=True,
        on_delete=models.SET_NULL, related_name='pick_tasks',
    )
    pick_list = models.JSONField(
        default=list,
        help_text='[{sku_id, bin_code, zone_name, qty_required, qty_picked, status, scanned_barcode}]',
    )
    items_picked = models.IntegerField(default=0)
    total_items = models.IntegerField(default=0)
    short_picks = models.JSONField(default=list)
    scan_errors = models.IntegerField(default=0)
    weight_actual_g = models.IntegerField(null=True, blank=True)
    weight_expected_g = models.IntegerField(null=True, blank=True)
    weight_check_passed = models.BooleanField(null=True, blank=True)
    label_printed = models.BooleanField(default=False)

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


# ── Phase 6: Warehouse, PackingStation, PutawayTask, OperatorShift ─────────


class Warehouse(NexusBaseModel):
    """
    Physical warehouse entity. Replaces TenantSettings 'warehouses' JSON config.
    Each warehouse has zones, bins, packing stations, and operational areas.
    """
    code = models.CharField(max_length=50, unique=True)
    name = models.CharField(max_length=255)
    lat = models.FloatField()
    lng = models.FloatField()
    address = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    is_accepting_orders = models.BooleanField(
        default=True,
        help_text='If False, new orders are not routed here; existing orders continue.'
    )
    priority = models.IntegerField(
        default=100,
        help_text='Lower number = higher priority when multiple warehouses can fulfill.'
    )

    class Meta:
        app_label = 'nexus_wms'
        unique_together = ('tenant', 'code')

    def __str__(self):
        return f"{self.code} - {self.name}"


class PackingStation(NexusBaseModel):
    """
    Physical or logical packing area. Associates pick tasks to packing lanes.
    Enables operator shift scheduling and station capacity management.
    """
    warehouse = models.ForeignKey(Warehouse, on_delete=models.CASCADE, related_name='packing_stations')
    code = models.CharField(max_length=50)
    name = models.CharField(max_length=255)
    capacity_per_hour = models.IntegerField(default=50)
    is_active = models.BooleanField(default=True)

    class Meta:
        app_label = 'nexus_wms'
        unique_together = ('tenant', 'warehouse', 'code')

    def __str__(self):
        return f"{self.warehouse.code}/{self.code}"


class PutawayTask(NexusBaseModel):
    """
    Inbound putaway task. Routes stock from RECEIVE zone to STORAGE bins.
    Links inbound receipts to bin locations.
    """
    STATUS_CHOICES = [
        ('ASSIGNED', 'Assigned'),
        ('IN_PROGRESS', 'In Progress'),
        ('COMPLETED', 'Completed'),
    ]

    warehouse = models.ForeignKey(Warehouse, on_delete=models.CASCADE, related_name='putaway_tasks')
    receipt_id = models.UUIDField(db_index=True)  # Links to inbound receipt
    sku = models.CharField(max_length=255)
    quantity_received = models.IntegerField()
    quantity_putaway = models.IntegerField(default=0)
    operator = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL,
        null=True, blank=True, related_name='putaway_tasks',
    )
    bin_location = models.ForeignKey(
        BinLocation, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='putaway_tasks',
    )
    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default='ASSIGNED')
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_wms'
        ordering = ['-created_at']

    def __str__(self):
        return f"Putaway {self.sku} ({self.status})"


class OperatorShift(NexusBaseModel):
    """
    Operator shift assignment to warehouse and packing station.
    Tracks hours, productivity metrics, and availability.
    """
    SHIFT_CHOICES = [
        ('MORNING', 'Morning (6am-2pm)'),
        ('AFTERNOON', 'Afternoon (2pm-10pm)'),
        ('NIGHT', 'Night (10pm-6am)'),
    ]

    warehouse = models.ForeignKey(Warehouse, on_delete=models.CASCADE, related_name='operator_shifts')
    packing_station = models.ForeignKey(
        PackingStation, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='operator_shifts',
    )
    operator = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='operator_shifts',
    )
    shift_type = models.CharField(max_length=15, choices=SHIFT_CHOICES)
    shift_date = models.DateField(db_index=True)
    planned_hours = models.FloatField(default=8.0)
    actual_hours = models.FloatField(null=True, blank=True)
    items_processed = models.IntegerField(default=0)
    breaks_taken = models.IntegerField(default=0)
    check_in_at = models.DateTimeField(null=True, blank=True)
    check_out_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        app_label = 'nexus_wms'
        unique_together = ('tenant', 'operator', 'shift_date', 'shift_type')

    def __str__(self):
        return f"{self.operator.username} - {self.shift_date} {self.shift_type}"


# ── InboundReceipt (Goods Receipt Note) for WMS ─────────────────────────────────────────


class InboundReceipt(NexusBaseModel):
    """
    Inbound Receipt at WMS level (WMS-side GRN).
    Links inbound dock receipts to vendor POs for 3-way match bridging.
    """
    STATUS_CHOICES = [
        ('PENDING',   'Pending'),
        ('IN_PROGRESS', 'In Progress'),
        ('COMPLETED', 'Completed'),
        ('DISPUTED',  'Disputed'),
    ]

    receipt_number = models.CharField(max_length=50, db_index=True)
    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default='PENDING')
    warehouse = models.ForeignKey(Warehouse, on_delete=models.CASCADE, related_name='inbound_receipts')
    
    # Link to vendor PO
    purchase_order_id = models.CharField(
        max_length=36, blank=True, db_index=True,
        help_text='UUID of nexus_vendors.PurchaseOrder this inbound relates to',
    )
    source_reference_json = models.JSONField(
        default=dict, blank=True,
        help_text='{"vendor_po_id": "...", "vendor_id": "..."} for bridging to vendor system',
    )
    
    received_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL,
        null=True, blank=True, related_name='wms_received_receipts',
    )
    notes = models.TextField(blank=True)
    received_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_wms'
        unique_together = ('tenant', 'receipt_number')
        ordering = ['-created_at']

    def __str__(self):
        return f"InboundReceipt {self.receipt_number} ({self.status})"


class InboundReceiptLineItem(NexusBaseModel):
    """Line items for Inbound Receipt — tracks received qty per SKU."""
    receipt = models.ForeignKey(InboundReceipt, on_delete=models.CASCADE, related_name='line_items')
    product_id = models.UUIDField(db_index=True)
    sku = models.CharField(max_length=100)
    ordered_qty = models.IntegerField(default=0)
    received_qty = models.IntegerField(default=0)
    accepted_qty = models.IntegerField(default=0)
    rejected_qty = models.IntegerField(default=0)
    qc_notes = models.TextField(blank=True)

    class Meta:
        app_label = 'nexus_wms'

    def __str__(self):
        return f"{self.sku} x{self.accepted_qty} (Receipt {self.receipt.receipt_number})"
