from django.db import models
from django.db.models import Q

from apps.nexus_core.models import NexusBaseModel


class StockBucket(NexusBaseModel):
    BUCKET_TYPE_CHOICES = [
        ('AVAILABLE', 'Available'),
        ('SOFT_RESERVED', 'Soft Reserved'),
        ('HARD_RESERVED', 'Hard Reserved'),
        ('IN_TRANSFER_PREP', 'In Transfer Prep'),
        ('DAMAGED', 'Damaged'),
        ('QUARANTINE', 'Quarantine'),
    ]

    product = models.ForeignKey(
        'nexus_products.Product', on_delete=models.CASCADE, related_name='stock_buckets'
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant', on_delete=models.CASCADE,
        null=True, blank=True, related_name='stock_buckets'
    )
    warehouse = models.CharField(max_length=100)
    bucket_type = models.CharField(max_length=20, choices=BUCKET_TYPE_CHOICES, default='AVAILABLE')
    quantity = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_inventory'
        unique_together = ('tenant', 'product', 'variant', 'warehouse', 'bucket_type')

    def __str__(self):
        return f"{self.product.sku} | {self.warehouse} | {self.bucket_type}: {self.quantity}"


class PlatformInventory(NexusBaseModel):
    product = models.ForeignKey(
        'nexus_products.Product', on_delete=models.CASCADE, related_name='platform_inventory'
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant', on_delete=models.CASCADE,
        null=True, blank=True, related_name='platform_inventory'
    )
    platform = models.CharField(max_length=50)
    confirmed_qty = models.IntegerField(default=0)
    in_transit_qty = models.IntegerField(default=0)
    reorder_point = models.IntegerField(default=0)
    safety_stock = models.IntegerField(default=0)
    min_transfer_qty = models.IntegerField(default=0)
    max_stock = models.IntegerField(default=0)
    sales_velocity_7d = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    sales_velocity_30d = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    days_of_supply = models.IntegerField(default=0)
    last_synced_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_inventory'
        unique_together = ('tenant', 'product', 'variant', 'platform')
        verbose_name_plural = 'Platform Inventory'

    def __str__(self):
        return f"{self.product.sku} on {self.platform}: {self.confirmed_qty}"


class InventoryTransaction(NexusBaseModel):
    product = models.ForeignKey(
        'nexus_products.Product', on_delete=models.CASCADE, related_name='inventory_transactions'
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant', on_delete=models.CASCADE,
        null=True, blank=True, related_name='inventory_transactions'
    )
    from_bucket = models.ForeignKey(
        StockBucket, on_delete=models.SET_NULL, null=True, blank=True, related_name='outgoing'
    )
    to_bucket = models.ForeignKey(
        StockBucket, on_delete=models.SET_NULL, null=True, blank=True, related_name='incoming'
    )
    quantity = models.IntegerField()
    reason = models.CharField(max_length=255)
    reference_type = models.CharField(max_length=50, blank=True)
    reference_id = models.CharField(max_length=36, blank=True)

    class Meta:
        app_label = 'nexus_inventory'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.product.sku}: {self.quantity} ({self.reason})"


class TransferOrder(NexusBaseModel):
    STATUS_CHOICES = [
        ('DRAFT', 'Draft'),
        ('CONFIRMED', 'Confirmed'),
        ('IN_TRANSIT', 'In Transit'),
        ('RECEIVED', 'Received'),
        ('DISCREPANCY', 'Discrepancy'),
        ('CLOSED', 'Closed'),
    ]

    from_warehouse = models.CharField(max_length=100)
    to_platform = models.CharField(max_length=50)
    sku_list_json = models.JSONField(default=list)
    qty_sent = models.IntegerField(default=0)
    qty_confirmed = models.IntegerField(default=0)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='DRAFT')
    carrier_awb = models.CharField(max_length=100, blank=True)
    discrepancy_qty = models.IntegerField(default=0)
    claim_ticket = models.CharField(max_length=100, blank=True)

    class Meta:
        app_label = 'nexus_inventory'

    def __str__(self):
        return f"Transfer {self.from_warehouse} → {self.to_platform} ({self.status})"


class PlatformThreshold(NexusBaseModel):
    product = models.ForeignKey(
        'nexus_products.Product', on_delete=models.CASCADE, related_name='platform_thresholds'
    )
    platform = models.CharField(max_length=50)
    reorder_point = models.IntegerField(default=0)
    min_transfer_qty = models.IntegerField(default=0)
    max_stock = models.IntegerField(default=0)
    safety_stock = models.IntegerField(default=0)
    lead_time_days = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_inventory'
        unique_together = ('tenant', 'product', 'platform')

    def __str__(self):
        return f"{self.product.sku} on {self.platform} thresholds"


# ─────────────────────────────────────────────────────────────────────────────
# PHASE 4: New Inventory Schema — StockBalance, StockLedger, Reorder Rules
# ─────────────────────────────────────────────────────────────────────────────


class StockBalance(NexusBaseModel):
    """
    Materialised stock balance per SKU per warehouse.
    One row per (tenant, product, variant, warehouse_id).
    Updated synchronously within every StockLedger write transaction.
    updated_at serves as the optimistic lock version marker.

    qty_available = qty_on_hand - qty_reserved  (computed, not stored)
    A PostgreSQL CHECK constraint (qty_on_hand >= 0) prevents negative stock.

    This replaces the multi-row StockBucket pattern with a single summary row
    per location, matching the DSA schema specification.
    """
    product = models.ForeignKey(
        'nexus_products.Product',
        on_delete=models.CASCADE,
        related_name='stock_balances',
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='stock_balances',
    )
    warehouse_id = models.CharField(
        max_length=100,
        help_text='Warehouse identifier — string until Phase 6 Warehouse entity is built',
    )
    qty_on_hand = models.IntegerField(
        default=0,
        help_text='Physically present stock at this location',
    )
    qty_reserved = models.IntegerField(
        default=0,
        help_text='Reserved for confirmed but unpicked orders',
    )
    qty_incoming = models.IntegerField(
        default=0,
        help_text='Expected inbound (open POs)',
    )
    qty_quarantine = models.IntegerField(
        default=0,
        help_text='Failed QC or damaged — awaiting disposition',
    )

    class Meta:
        app_label = 'nexus_inventory'
        unique_together = ('tenant', 'product', 'variant', 'warehouse_id')
        indexes = [
            models.Index(fields=['tenant', 'product', 'warehouse_id']),
            models.Index(fields=['tenant', 'warehouse_id']),
        ]
        constraints = [
            models.CheckConstraint(
                check=Q(qty_on_hand__gte=0),
                name='inventory_stockbalance_qty_on_hand_non_negative',
            ),
        ]

    @property
    def qty_available(self) -> int:
        """Computed: qty_on_hand - qty_reserved. Never negative."""
        return max(0, self.qty_on_hand - self.qty_reserved)

    def __str__(self):
        sku = self.product.sku
        return (
            f'{sku} @ {self.warehouse_id}: '
            f'on_hand={self.qty_on_hand} reserved={self.qty_reserved} '
            f'available={self.qty_available}'
        )


class StockLedger(NexusBaseModel):
    """
    Immutable, append-only stock movement log.
    Every change in stock writes a new row. Source of truth.
    The materialised StockBalance is always derivable by summing the ledger.

    Immutability enforced by overriding save() and delete().
    PostgreSQL RLS added in migration (same pattern as AuditLog Phase 3).
    """

    MOVEMENT_TYPE_CHOICES = [
        ('INBOUND_PO',            'Inbound from Purchase Order GRN'),
        ('INBOUND_RETURN',        'Inbound from Customer Return (QC Pass)'),
        ('INBOUND_TRANSFER',      'Inbound from Warehouse Transfer'),
        ('INBOUND_ADJUSTMENT',    'Inbound Manual Adjustment'),
        ('OUTBOUND_ORDER',        'Outbound — Order Dispatched'),
        ('OUTBOUND_TRANSFER',     'Outbound — Warehouse Transfer'),
        ('OUTBOUND_SCRAPPED',     'Outbound — Damaged / Written Off'),
        ('OUTBOUND_ADJUSTMENT',   'Outbound Manual Adjustment'),
        ('RESERVE',               'Reserved — Order Confirmed'),
        ('RESERVE_RELEASE',       'Reservation Released — Order Cancelled'),
        ('ADJUSTMENT_INCREASE',   'Manual Positive Adjustment'),
        ('ADJUSTMENT_DECREASE',   'Manual Negative Adjustment'),
        ('CYCLE_COUNT_RECONCILE', 'Cycle Count Reconciliation'),
    ]

    product = models.ForeignKey(
        'nexus_products.Product',
        on_delete=models.CASCADE,
        related_name='stock_ledger_entries',
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='stock_ledger_entries',
    )
    warehouse_id = models.CharField(max_length=100)
    movement_type = models.CharField(
        max_length=30,
        choices=MOVEMENT_TYPE_CHOICES,
        db_index=True,
    )
    qty_delta = models.IntegerField(
        help_text='Positive = stock in, Negative = stock out',
    )
    balance_after = models.IntegerField(
        help_text='qty_on_hand after this transaction',
    )
    reference_type = models.CharField(
        max_length=50,
        choices=[
            ('ORDER',        'Order'),
            ('PO',           'Purchase Order'),
            ('RETURN',       'Return'),
            ('ADJUSTMENT',   'Manual Adjustment'),
            ('TRANSFER',     'Transfer Order'),
            ('CYCLE_COUNT',  'Cycle Count'),
            ('SYSTEM',       'System'),
        ],
    )
    reference_id = models.CharField(max_length=36)
    notes = models.TextField(blank=True)

    class Meta:
        app_label = 'nexus_inventory'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'product', 'warehouse_id', 'created_at']),
            models.Index(fields=['tenant', 'reference_type', 'reference_id']),
            models.Index(fields=['tenant', 'movement_type', 'created_at']),
        ]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            from django.db import IntegrityError
            raise IntegrityError('StockLedger entries are immutable and cannot be updated.')
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        from django.db import IntegrityError
        raise IntegrityError('StockLedger entries are immutable and cannot be deleted.')

    def __str__(self):
        direction = '+' if self.qty_delta >= 0 else ''
        return (
            f'{self.product.sku} @ {self.warehouse_id}: '
            f'{direction}{self.qty_delta} ({self.movement_type}) '
            f'→ balance={self.balance_after}'
        )


class ReorderRule(NexusBaseModel):
    """
    Defines reorder triggers per SKU per warehouse.
    Evaluated every 15 minutes by check_reorder_rules Celery Beat task.
    If auto_po_enabled: creates a draft PurchaseOrder (Phase 10 stub).
    If not: fires inventory.reorder_triggered event and sends notification.
    """
    product = models.ForeignKey(
        'nexus_products.Product',
        on_delete=models.CASCADE,
        related_name='reorder_rules',
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='reorder_rules',
    )
    warehouse_id = models.CharField(max_length=100)
    reorder_point = models.IntegerField(
        help_text='Trigger when effective_available falls to or below this level',
    )
    reorder_qty = models.IntegerField(
        help_text='Default quantity to reorder',
    )
    max_stock_level = models.IntegerField(
        null=True,
        blank=True,
        help_text='If set: reorder_qty = max_stock_level - current_on_hand + incoming',
    )
    preferred_vendor_id = models.UUIDField(
        null=True,
        blank=True,
        help_text='FK to Vendor (Phase 9 — stored as UUID for now)',
    )
    auto_po_enabled = models.BooleanField(
        default=False,
        help_text='If True: auto-create draft PO. If False: alert Manager only.',
    )
    lead_time_days = models.IntegerField(default=7)
    safety_stock_days = models.IntegerField(default=3)
    is_active = models.BooleanField(default=True, db_index=True)
    last_triggered_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_inventory'
        unique_together = ('tenant', 'product', 'variant', 'warehouse_id')
        indexes = [
            models.Index(fields=['tenant', 'is_active']),
        ]

    def __str__(self):
        return (
            f'ReorderRule: {self.product.sku} @ {self.warehouse_id} '
            f'(reorder at {self.reorder_point}, qty {self.reorder_qty})'
        )


class ChannelInventoryRule(NexusBaseModel):
    """
    Controls how much inventory is exposed to each sales channel.
    push_qty = min(qty_available - inventory_buffer, max_qty_push)
    Updated whenever StockBalance changes for this product.
    """
    product = models.ForeignKey(
        'nexus_products.Product',
        on_delete=models.CASCADE,
        related_name='channel_inventory_rules',
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='channel_inventory_rules',
    )
    channel = models.CharField(
        max_length=50,
        help_text='Channel identifier e.g. AMAZON_IN, SHOPIFY, WEBSITE',
    )
    inventory_buffer = models.IntegerField(
        default=0,
        help_text='Units to hold back from channel; never pushed',
    )
    max_qty_push = models.IntegerField(
        default=9999,
        help_text='Hard cap on units pushed to channel',
    )
    price_sync_enabled = models.BooleanField(default=False)
    commission_rate = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=0,
        help_text='Channel commission % for margin calculations',
    )
    tax_code = models.CharField(max_length=50, blank=True)
    is_active = models.BooleanField(default=True, db_index=True)
    last_pushed_qty = models.IntegerField(
        default=0,
        help_text='Last qty successfully pushed to this channel',
    )
    last_pushed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_inventory'
        unique_together = ('tenant', 'product', 'variant', 'channel')
        indexes = [
            models.Index(fields=['tenant', 'channel', 'is_active']),
        ]

    def __str__(self):
        return f'{self.product.sku} → {self.channel} (buffer={self.inventory_buffer})'


class DemandForecast(NexusBaseModel):
    """Weekly demand forecast per SKU, generated by the forecasting engine."""
    PERIOD_CHOICES = [('WEEK', 'Week'), ('MONTH', 'Month')]
    MODEL_CHOICES = [
        ('SMA', 'Simple Moving Average'),
        ('EWM', 'Exponential Weighted Mean'),
        ('TREND', 'Linear Trend'),
    ]

    variant_id = models.UUIDField(db_index=True)
    sku = models.CharField(max_length=100, db_index=True)
    period_type = models.CharField(max_length=10, choices=PERIOD_CHOICES, default='WEEK')
    period_start = models.DateField(db_index=True)
    predicted_qty = models.IntegerField(default=0)
    lower_bound = models.IntegerField(default=0)
    upper_bound = models.IntegerField(default=0)
    confidence = models.FloatField(default=0.8)
    model_used = models.CharField(max_length=10, choices=MODEL_CHOICES, default='EWM')
    reorder_suggested = models.BooleanField(default=False)
    reorder_qty = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_inventory'
        unique_together = ('tenant', 'variant_id', 'period_type', 'period_start')
        indexes = [
            models.Index(fields=['tenant', 'sku', '-period_start']),
            models.Index(fields=['tenant', 'reorder_suggested']),
        ]

    def __str__(self):
        return f"Forecast {self.sku} {self.period_start} → {self.predicted_qty}"
