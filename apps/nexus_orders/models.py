import datetime
import uuid

from django.conf import settings
from django.core.cache import cache
from django.db import IntegrityError, models
from django.db.models import CASCADE, Index, PROTECT, SET_NULL

from apps.nexus_core.models import NexusBaseModel
from apps.nexus_core.managers import NexusTenantManager


# ─── CUSTOM MANAGER ──────────────────────────────────────────

class OrderManager(NexusTenantManager):
    """
    Extends NexusTenantManager with order-specific querysets.
    """

    def self_ship(self):
        """Only self-ship orders. Used for all OMS operational views."""
        return self.get_queryset().filter(
            fulfilment_type=FulfilmentType.SELF_SHIP
        )

    def platform_fulfilled(self):
        """Platform orders — analytics only."""
        return self.get_queryset().filter(
            fulfilment_type=FulfilmentType.PLATFORM_FULFILLED
        )

    def ongoing(self):
        """
        Self-ship orders that need operator attention.
        Used for the main OMS dashboard Ongoing Orders list.
        """
        ONGOING_STATUSES = [
            OrderStatus.CONFIRMED,
            OrderStatus.PROCESSING,
            OrderStatus.PACKED,
            OrderStatus.READY_FOR_PICKUP,
            OrderStatus.ON_HOLD,
            OrderStatus.UNDER_REVIEW,
        ]
        return self.self_ship().filter(status__in=ONGOING_STATUSES)

    def pending_dispatch(self):
        """Packed orders ready for manifest and carrier pickup."""
        return self.self_ship().filter(
            status__in=[
                OrderStatus.PACKED,
                OrderStatus.READY_FOR_PICKUP,
            ]
        )

    def in_transit(self):
        """Dispatched orders currently with carrier."""
        return self.self_ship().filter(
            status__in=[
                OrderStatus.SHIPPED,
                OrderStatus.IN_LOGISTICS,
                OrderStatus.OUT_FOR_DELIVERY,
            ]
        )

    def completed(self):
        """Terminal status orders — for completed orders tab."""
        COMPLETED_STATUSES = [
            OrderStatus.DELIVERED,
            OrderStatus.CANCELLED,
            OrderStatus.RTO_DELIVERED,
            OrderStatus.LOST_IN_TRANSIT,
        ]
        return self.self_ship().filter(status__in=COMPLETED_STATUSES)

    def cod_orders(self):
        """All undelivered COD orders."""
        return self.self_ship().filter(
            is_cod=True
        ).exclude(
            status__in=[
                OrderStatus.DELIVERED,
                OrderStatus.CANCELLED,
                OrderStatus.RTO_DELIVERED,
            ]
        )

    def high_risk(self):
        """Orders with ai_risk_score above 70."""
        return self.self_ship().filter(ai_risk_score__gte=70)

    def for_customer(self, customer_id):
        return self.get_queryset().filter(customer_id=customer_id)

    def created_today(self):
        from django.utils import timezone
        today = timezone.now().date()
        return self.get_queryset().filter(created_at__date=today)

    def revenue_today(self):
        """Returns total grand_total_paise for delivered orders today."""
        from django.db.models import Sum
        from django.utils import timezone
        today = timezone.now().date()
        result = self.self_ship().filter(
            status=OrderStatus.DELIVERED,
            delivered_at__date=today
        ).aggregate(total=Sum('grand_total_paise'))
        return result['total'] or 0


# ─── CONSTANTS / CHOICES ─────────────────────────────────────


class OrderStatus(models.TextChoices):
    PENDING_PAYMENT = 'PENDING_PAYMENT', 'Pending Payment'
    CONFIRMED = 'CONFIRMED', 'Confirmed'
    PROCESSING = 'PROCESSING', 'Processing'
    PACKED = 'PACKED', 'Packed'
    READY_FOR_PICKUP = 'READY_FOR_PICKUP', 'Ready for Pickup'
    SHIPPED = 'SHIPPED', 'Shipped'
    IN_LOGISTICS = 'IN_LOGISTICS', 'In Logistics'
    OUT_FOR_DELIVERY = 'OUT_FOR_DELIVERY', 'Out for Delivery'
    DELIVERED = 'DELIVERED', 'Delivered'
    ON_HOLD = 'ON_HOLD', 'On Hold'
    UNDER_REVIEW = 'UNDER_REVIEW', 'Under Review'
    CANCELLED = 'CANCELLED', 'Cancelled'
    RTO_INITIATED = 'RTO_INITIATED', 'RTO Initiated'
    RTO_IN_TRANSIT = 'RTO_IN_TRANSIT', 'RTO In Transit'
    RTO_DELIVERED = 'RTO_DELIVERED', 'RTO Delivered'
    LOST_IN_TRANSIT = 'LOST_IN_TRANSIT', 'Lost in Transit'


class FulfilmentType(models.TextChoices):
    SELF_SHIP = 'SELF_SHIP', 'Self Ship'
    PLATFORM_FULFILLED = 'PLATFORM_FULFILLED', 'Platform Fulfilled'


class OrderChannel(models.TextChoices):
    WEBSITE = 'WEBSITE', 'Website'
    APP = 'APP', 'Mobile App'
    WHATSAPP = 'WHATSAPP', 'WhatsApp'
    POS = 'POS', 'Point of Sale'
    B2B_PORTAL = 'B2B_PORTAL', 'B2B Portal'
    AMAZON = 'AMAZON', 'Amazon'
    FLIPKART = 'FLIPKART', 'Flipkart'
    MEESHO = 'MEESHO', 'Meesho'
    BLINKIT = 'BLINKIT', 'Blinkit'
    ZEPTO = 'ZEPTO', 'Zepto'
    SWIGGY = 'SWIGGY', 'Swiggy Instamart'
    MANUAL = 'MANUAL', 'Manual Entry'


class CommChannel(models.TextChoices):
    EMAIL_SMS = 'EMAIL_SMS', 'Email + SMS'
    WHATSAPP = 'WHATSAPP', 'WhatsApp'
    EMAIL_ONLY = 'EMAIL_ONLY', 'Email Only'
    NONE = 'NONE', 'No Notifications'


class PaymentMethod(models.TextChoices):
    COD = 'COD', 'Cash on Delivery'
    UPI = 'UPI', 'UPI'
    CARD = 'CARD', 'Card'
    NET_BANKING = 'NET_BANKING', 'Net Banking'
    WALLET = 'WALLET', 'Wallet'
    BNPL = 'BNPL', 'Buy Now Pay Later'
    CREDIT_TERMS = 'CREDIT_TERMS', 'Credit Terms (B2B)'
    PREPAID = 'PREPAID', 'Prepaid (Other)'


class PaymentStatus(models.TextChoices):
    UNPAID = 'UNPAID', 'Unpaid'
    PARTIALLY_PAID = 'PARTIALLY_PAID', 'Partially Paid'
    PAID = 'PAID', 'Paid'
    REFUND_INITIATED = 'REFUND_INITIATED', 'Refund Initiated'
    REFUNDED = 'REFUNDED', 'Refunded'
    FAILED = 'FAILED', 'Failed'


class CancellationReason(models.TextChoices):
    CUSTOMER_REQUEST = 'CUSTOMER_REQUEST', 'Customer Request'
    OUT_OF_STOCK = 'OUT_OF_STOCK', 'Out of Stock'
    FRAUD_DETECTED = 'FRAUD_DETECTED', 'Fraud Detected'
    PAYMENT_FAILED = 'PAYMENT_FAILED', 'Payment Failed'
    COD_RISK = 'COD_RISK', 'COD Risk'
    UNSERVICEABLE_PINCODE = 'UNSERVICEABLE_PINCODE', 'Unserviceable Pincode'
    DUPLICATE_ORDER = 'DUPLICATE_ORDER', 'Duplicate Order'
    OPERATOR_CANCEL = 'OPERATOR_CANCEL', 'Operator Cancelled'
    AUTO_CANCEL_TIMEOUT = 'AUTO_CANCEL_TIMEOUT', 'Auto Cancel Timeout'
    SYSTEM_ERROR = 'SYSTEM_ERROR', 'System Error'


# ─── VALID STATUS TRANSITIONS ────────────────────────────────

VALID_TRANSITIONS = {
    OrderStatus.PENDING_PAYMENT: [
        OrderStatus.CONFIRMED,
        OrderStatus.CANCELLED,
    ],
    OrderStatus.CONFIRMED: [
        OrderStatus.PROCESSING,
        OrderStatus.ON_HOLD,
        OrderStatus.UNDER_REVIEW,
        OrderStatus.CANCELLED,
    ],
    OrderStatus.PROCESSING: [
        OrderStatus.PACKED,
        OrderStatus.ON_HOLD,
        OrderStatus.CANCELLED,
    ],
    OrderStatus.PACKED: [
        OrderStatus.READY_FOR_PICKUP,
        OrderStatus.SHIPPED,
        OrderStatus.ON_HOLD,
    ],
    OrderStatus.READY_FOR_PICKUP: [
        OrderStatus.SHIPPED,
        OrderStatus.ON_HOLD,
    ],
    OrderStatus.SHIPPED: [
        OrderStatus.IN_LOGISTICS,
        OrderStatus.DELIVERED,
        OrderStatus.ON_HOLD,
    ],
    OrderStatus.IN_LOGISTICS: [
        OrderStatus.OUT_FOR_DELIVERY,
        OrderStatus.ON_HOLD,
        OrderStatus.RTO_INITIATED,
        OrderStatus.LOST_IN_TRANSIT,
    ],
    OrderStatus.OUT_FOR_DELIVERY: [
        OrderStatus.DELIVERED,
        OrderStatus.RTO_INITIATED,
    ],
    OrderStatus.DELIVERED: [],
    OrderStatus.ON_HOLD: [
        OrderStatus.CONFIRMED,
        OrderStatus.PROCESSING,
        OrderStatus.CANCELLED,
        OrderStatus.UNDER_REVIEW,
    ],
    OrderStatus.UNDER_REVIEW: [
        OrderStatus.CONFIRMED,
        OrderStatus.CANCELLED,
    ],
    OrderStatus.CANCELLED: [],
    OrderStatus.RTO_INITIATED: [
        OrderStatus.RTO_IN_TRANSIT,
    ],
    OrderStatus.RTO_IN_TRANSIT: [
        OrderStatus.RTO_DELIVERED,
        OrderStatus.LOST_IN_TRANSIT,
    ],
    OrderStatus.RTO_DELIVERED: [],
    OrderStatus.LOST_IN_TRANSIT: [],
}


# ─── Order MODEL ─────────────────────────────────────────────


class Order(NexusBaseModel):
    # Identity
    order_number = models.CharField(max_length=30, db_index=True)

    # Channel and source
    channel = models.CharField(max_length=30, choices=OrderChannel.choices)
    fulfilment_type = models.CharField(
        max_length=30, choices=FulfilmentType.choices,
        default=FulfilmentType.SELF_SHIP
    )
    external_order_id = models.CharField(max_length=255, blank=True)

    # Customer
    customer = models.ForeignKey(
        'nexus_customers.Customer',
        on_delete=PROTECT,
        related_name='orders'
    )
    shipping_address = models.JSONField()
    billing_address = models.JSONField(null=True, blank=True)

    # Status
    status = models.CharField(
        max_length=30, choices=OrderStatus.choices,
        default=OrderStatus.PENDING_PAYMENT,
        db_index=True
    )
    prev_status = models.CharField(max_length=30, blank=True)

    # Payment
    payment_method = models.CharField(max_length=30, choices=PaymentMethod.choices)
    payment_status = models.CharField(
        max_length=30, choices=PaymentStatus.choices,
        default=PaymentStatus.UNPAID
    )
    comm_channel = models.CharField(
        max_length=20, choices=CommChannel.choices,
        default=CommChannel.EMAIL_SMS
    )

    # Money (all in paise — Integer only)
    subtotal_paise = models.IntegerField(default=0)
    discount_paise = models.IntegerField(default=0)
    coupon_discount_paise = models.IntegerField(default=0)
    shipping_paise = models.IntegerField(default=0)
    tax_paise = models.IntegerField(default=0)
    cgst_paise = models.IntegerField(default=0)
    sgst_paise = models.IntegerField(default=0)
    igst_paise = models.IntegerField(default=0)
    cess_paise = models.IntegerField(default=0)
    grand_total_paise = models.IntegerField(default=0)
    cod_charge_paise = models.IntegerField(default=0)
    gift_wrap_paise = models.IntegerField(default=0)

    currency = models.CharField(max_length=3, default='INR')

    # Logistics
    selected_carrier_code = models.CharField(max_length=50, blank=True)
    carrier_recommendation = models.CharField(max_length=500, blank=True)
    carrier_routing_rule_id = models.UUIDField(null=True, blank=True)

    # Checkout Intelligence
    checkout_token = models.CharField(max_length=128, blank=True, db_index=True)
    ai_risk_score = models.IntegerField(default=0)
    ai_risk_flags = models.JSONField(default=list)
    checkout_intelligence_response = models.JSONField(null=True, blank=True)

    # COD specific
    is_cod = models.BooleanField(default=False)
    cod_verified = models.BooleanField(default=False)

    # Seller info (for GST — intra vs inter-state calculation)
    seller_state_code = models.CharField(max_length=3, blank=True)
    buyer_state_code = models.CharField(max_length=3, blank=True)
    is_interstate = models.BooleanField(default=False)

    # Operational
    warehouse_id = models.UUIDField(null=True, blank=True)
    operator_notes = models.TextField(blank=True)
    cancellation_reason = models.CharField(
        max_length=50, choices=CancellationReason.choices,
        blank=True
    )
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancelled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True, blank=True,
        on_delete=SET_NULL,
        related_name='cancelled_orders'
    )

    # Timestamps
    confirmed_at = models.DateTimeField(null=True, blank=True)
    packed_at = models.DateTimeField(null=True, blank=True)
    dispatched_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)

    # Tags and metadata
    tags = models.JSONField(default=list)
    custom_fields = models.JSONField(default=dict)
    source_metadata = models.JSONField(default=dict)

    # Custom manager with order-specific querysets
    objects = OrderManager()

    class Meta:
        app_label = 'nexus_orders'
        ordering = ['-created_at']
        unique_together = ('tenant', 'order_number')
        indexes = [
            Index(fields=['tenant', 'status']),
            Index(fields=['tenant', 'channel']),
            Index(fields=['tenant', 'fulfilment_type']),
            Index(fields=['tenant', 'created_at']),
            Index(fields=['tenant', 'customer']),
            Index(fields=['tenant', 'payment_method', 'payment_status']),
            Index(fields=['order_number']),
            Index(fields=['external_order_id']),
            Index(fields=['checkout_token']),
        ]

    def save(self, *args, **kwargs):
        if not self.order_number:
            self.order_number = self._generate_order_number()
        if self.payment_method == PaymentMethod.COD:
            self.is_cod = True
        self._calculate_interstate()
        super().save(*args, **kwargs)

    def _generate_order_number(self) -> str:
        """Generate a unique order number using database sequence."""
        from django.db import connection
        year = datetime.date.today().year
        seq_name = f"order_seq_{self.tenant_id}_{year}"
        
        with connection.cursor() as cursor:
            # Create sequence if it doesn't exist (PostgreSQL specific)
            cursor.execute(f"""
                DO $$
                BEGIN
                    IF NOT EXISTS (
                        SELECT 1 FROM pg_sequences 
                        WHERE schemaname = 'public' AND sequencename = '{seq_name}'
                    ) THEN
                        CREATE SEQUENCE public."{seq_name}" START 1;
                    END IF;
                END $$;
            """)
            # Get next value
            cursor.execute(f'SELECT nextval(\'public."{seq_name}"\')')
            seq = cursor.fetchone()[0]
        
        return f"NXS-{year}-{seq:06d}"

    def _calculate_interstate(self):
        if self.seller_state_code and self.buyer_state_code:
            self.is_interstate = (
                self.seller_state_code != self.buyer_state_code
            )

    def transition_to(
        self,
        new_status: str,
        changed_by=None,
        reason: str = '',
        automation_trigger: str = '',
    ) -> None:
        from .services.status_engine import StatusEngine
        return StatusEngine.transition(
            order=self,
            new_status=new_status,
            changed_by=changed_by,
            reason=reason,
            automation_trigger=automation_trigger,
        )

    def calculate_totals(self) -> None:
        items = self.line_items.filter(is_deleted=False)
        self.subtotal_paise = sum(i.line_total_paise for i in items)
        self.grand_total_paise = (
            self.subtotal_paise
            - self.discount_paise
            - self.coupon_discount_paise
            + self.shipping_paise
            + self.tax_paise
            + self.cod_charge_paise
            + self.gift_wrap_paise
        )
        self.save(update_fields=[
            'subtotal_paise', 'grand_total_paise', 'updated_at'
        ])

    @property
    def is_self_ship(self) -> bool:
        return self.fulfilment_type == FulfilmentType.SELF_SHIP

    @property
    def is_platform_fulfilled(self) -> bool:
        return self.fulfilment_type == FulfilmentType.PLATFORM_FULFILLED

    @property
    def is_cancellable(self) -> bool:
        return self.status in [
            OrderStatus.PENDING_PAYMENT,
            OrderStatus.CONFIRMED,
            OrderStatus.PROCESSING,
        ]

    @property
    def grand_total_rupees(self) -> float:
        return self.grand_total_paise / 100

    @property
    def item_count(self) -> int:
        return self.line_items.filter(is_deleted=False).count()

    @property
    def total_quantity(self) -> int:
        return sum(
            i.quantity for i in self.line_items.filter(is_deleted=False)
        )

    def __str__(self):
        return f"{self.order_number} — {self.status}"


# ─── OrderLineItem MODEL ─────────────────────────────────────


class OrderLineItem(NexusBaseModel):
    order = models.ForeignKey(
        Order, on_delete=CASCADE, related_name='line_items'
    )
    product = models.ForeignKey(
        'nexus_products.Product',
        on_delete=PROTECT,
        related_name='order_lines'
    )
    variant = models.ForeignKey(
        'nexus_products.ProductVariant',
        null=True, blank=True,
        on_delete=PROTECT,
        related_name='order_lines'
    )

    # Snapshot fields
    sku = models.CharField(max_length=100)
    product_name = models.CharField(max_length=500)
    variant_name = models.CharField(max_length=255, blank=True)
    hsn_code = models.CharField(max_length=20, blank=True)
    product_image_url = models.URLField(blank=True)

    # Quantity
    quantity = models.IntegerField()
    cancelled_quantity = models.IntegerField(default=0)

    # Money (paise)
    unit_price_paise = models.IntegerField()
    compare_price_paise = models.IntegerField(default=0)
    line_discount_paise = models.IntegerField(default=0)
    line_total_paise = models.IntegerField()
    tax_paise = models.IntegerField(default=0)
    cgst_paise = models.IntegerField(default=0)
    sgst_paise = models.IntegerField(default=0)
    igst_paise = models.IntegerField(default=0)
    cost_price_paise = models.IntegerField(default=0)

    # Custom products
    production_job_id = models.UUIDField(null=True, blank=True)
    custom_spec = models.JSONField(default=dict)

    # Fulfilment tracking
    fulfilled_quantity = models.IntegerField(default=0)
    returned_quantity = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_orders'
        ordering = ['created_at']

    def save(self, *args, **kwargs):
        if not self.sku and self.variant:
            self.sku = self.variant.sku
        elif not self.sku and self.product:
            self.sku = self.product.sku
        if not self.product_name:
            self.product_name = self.product.name
        self.line_total_paise = (
            (self.unit_price_paise * self.quantity)
            - self.line_discount_paise
        )
        super().save(*args, **kwargs)

    @property
    def effective_quantity(self) -> int:
        return self.quantity - self.cancelled_quantity

    @property
    def margin_paise(self) -> int:
        if self.cost_price_paise:
            return self.line_total_paise - (
                self.cost_price_paise * self.quantity
            )
        return 0

    def __str__(self):
        return f"{self.order.order_number} — {self.sku} x{self.quantity}"


# ─── OrderStatusHistory MODEL ────────────────────────────────


class OrderStatusHistory(NexusBaseModel):
    order = models.ForeignKey(
        Order, on_delete=CASCADE, related_name='status_history'
    )
    from_status = models.CharField(max_length=30, blank=True)
    to_status = models.CharField(max_length=30, choices=OrderStatus.choices)
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True, blank=True,
        on_delete=SET_NULL,
        related_name='+'
    )
    reason = models.CharField(max_length=500, blank=True)
    automation_trigger = models.CharField(max_length=100, blank=True)
    notes = models.TextField(blank=True)
    metadata = models.JSONField(default=dict)

    class Meta:
        app_label = 'nexus_orders'
        ordering = ['created_at']
        indexes = [
            Index(fields=['order', 'created_at']),
        ]

    def save(self, *args, **kwargs):
        if self.pk:
            raise IntegrityError(
                "OrderStatusHistory records are immutable."
            )
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise IntegrityError(
            "OrderStatusHistory records cannot be deleted."
        )

    def soft_delete(self, *args, **kwargs):
        raise IntegrityError(
            "OrderStatusHistory records cannot be soft deleted."
        )


# ─── OrderNote MODEL ─────────────────────────────────────────


class OrderNote(NexusBaseModel):
    order = models.ForeignKey(
        Order, on_delete=CASCADE, related_name='notes'
    )
    note = models.TextField()
    is_pinned = models.BooleanField(default=False)
    added_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=SET_NULL,
        null=True,
        related_name='+'
    )

    class Meta:
        app_label = 'nexus_orders'
        ordering = ['-is_pinned', '-created_at']


# ─── BulkOperation MODEL ────────────────────────────────────


class BulkOperation(NexusBaseModel):
    operation_type = models.CharField(max_length=50, choices=[
        ('BULK_CONFIRM', 'Bulk Confirm'),
        ('BULK_CANCEL', 'Bulk Cancel'),
        ('BULK_LABEL_PRINT', 'Bulk Label Print'),
        ('BULK_MANIFEST', 'Bulk Manifest'),
        ('BULK_ASSIGN_CARRIER', 'Bulk Assign Carrier'),
        ('BULK_TAG', 'Bulk Tag'),
        ('BULK_EXPORT', 'Bulk Export'),
    ])
    order_ids = models.JSONField()
    order_numbers = models.JSONField()
    total_count = models.IntegerField(default=0)
    success_count = models.IntegerField(default=0)
    failed_count = models.IntegerField(default=0)
    status = models.CharField(max_length=20, choices=[
        ('QUEUED', 'Queued'),
        ('PROCESSING', 'Processing'),
        ('COMPLETED', 'Completed'),
        ('PARTIAL', 'Partial Success'),
        ('FAILED', 'Failed'),
    ], default='QUEUED')
    result_json = models.JSONField(default=dict)
    initiated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=SET_NULL,
        null=True,
        related_name='+'
    )
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_orders'

