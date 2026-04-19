
from django.conf import settings
from django.db import IntegrityError, models
from django.db.models import CASCADE, PROTECT, SET_NULL, Index

from apps.nexus_core.models import NexusBaseModel


class Carrier(NexusBaseModel):
    """
    Logistics carrier configuration.
    Stores API credentials and service settings per tenant.
    """
    CARRIER_CODE_CHOICES = [
        ('SHIPROCKET', 'Shiprocket'),
        ('DELHIVERY', 'Delhivery'),
        ('EKART', 'Ekart'),
        ('NIMBUSPOST', 'NimbusPost'),
        ('BLUE_DART', 'Blue Dart'),
        ('DTDC', 'DTDC'),
        ('SHADOWFAX', 'Shadowfax'),
        ('ARAMEX', 'Aramex'),
        ('SMSA', 'SMSA'),
        ('FETCHR', 'Fetchr'),
        ('MANUAL', 'Manual Entry'),
    ]

    API_TYPE_CHOICES = [
        ('SHIPROCKET', 'Shiprocket REST API'),
        ('DELHIVERY', 'Delhivery REST API'),
        ('EKART', 'Ekart REST API'),
        ('NIMBUSPOST', 'NimbusPost REST API'),
        ('BLUE_DART', 'Blue Dart API'),
        ('DTDC', 'DTDC API'),
        ('SHADOWFAX', 'Shadowfax API'),
        ('ARAMEX', 'Aramex API'),
        ('SMSA', 'SMSA API'),
        ('FETCHR', 'Fetchr API'),
        ('MANUAL', 'Manual - No API'),
    ]

    code = models.CharField(max_length=50, choices=CARRIER_CODE_CHOICES)
    name = models.CharField(max_length=100)
    display_name = models.CharField(max_length=100, blank=True)
    is_active = models.BooleanField(default=True)
    is_default = models.BooleanField(default=False)

    # API Configuration
    api_type = models.CharField(max_length=50, choices=API_TYPE_CHOICES)
    api_base_url = models.URLField(blank=True)
    api_key = models.CharField(max_length=500, blank=True)
    api_secret = models.CharField(max_length=500, blank=True)
    api_token = models.TextField(blank=True)  # For OAuth tokens
    token_expires_at = models.DateTimeField(null=True, blank=True)

    # Service capabilities
    supports_cod = models.BooleanField(default=True)
    supports_prepaid = models.BooleanField(default=True)
    supports_reverse = models.BooleanField(default=False)  # RTO/returns

    # Coverage
    serviceable_pincodes = models.JSONField(default=list)  # If restricted
    unserviceable_pincodes = models.JSONField(default=list)

    # NDR Configuration
    ndr_max_attempts = models.IntegerField(default=3)
    ndr_auto_retry = models.BooleanField(default=True)
    ndr_retry_interval_hours = models.IntegerField(default=24)

    # Tracking
    tracking_url_template = models.CharField(
        max_length=500,
        default='https://track.example.com/?awb={awb}',
        help_text='Use {awb} as placeholder'
    )

    # Rate card (simplified - can be expanded to separate model)
    base_rate_paise = models.IntegerField(default=0)
    weight_rate_per_500g_paise = models.IntegerField(default=0)
    cod_charge_paise = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_logistics'
        verbose_name_plural = 'Carriers'
        unique_together = ('tenant', 'code')

    def __str__(self):
        return f"{self.display_name or self.name} ({self.code})"

    def get_tracking_url(self, awb: str) -> str:
        return self.tracking_url_template.format(awb=awb)


class Shipment(NexusBaseModel):
    """
    A shipment represents a package dispatched to a carrier.
    One order can have multiple shipments (split shipments).
    """
    SHIPMENT_STATUS_CHOICES = [
        ('CREATED', 'Created'),
        ('LABEL_GENERATED', 'Label Generated'),
        ('PICKUP_SCHEDULED', 'Pickup Scheduled'),
        ('PICKED_UP', 'Picked Up'),
        ('IN_TRANSIT', 'In Transit'),
        ('OUT_FOR_DELIVERY', 'Out for Delivery'),
        ('DELIVERED', 'Delivered'),
        ('NDR', 'Non-Delivery Report'),
        ('RTO_INITIATED', 'RTO Initiated'),
        ('RTO_IN_TRANSIT', 'RTO In Transit'),
        ('RTO_DELIVERED', 'RTO Delivered'),
        ('LOST', 'Lost in Transit'),
        ('DAMAGED', 'Damaged'),
        ('CANCELLED', 'Cancelled'),
    ]

    SHIPMENT_TYPE_CHOICES = [
        ('FORWARD', 'Forward Delivery'),
        ('RTO', 'Return to Origin'),
        ('REVERSE', 'Reverse Pickup'),
    ]

    # Relations
    order = models.ForeignKey(
        'nexus_orders.Order',
        on_delete=CASCADE,
        related_name='shipments'
    )
    carrier = models.ForeignKey(
        Carrier,
        on_delete=PROTECT,
        related_name='shipments'
    )

    # AWB (Air Waybill) - the tracking number
    awb = models.CharField(max_length=100, db_index=True, unique=True)
    awb_barcode_data = models.CharField(max_length=200, blank=True)

    # Shipment details
    shipment_type = models.CharField(
        max_length=20,
        choices=SHIPMENT_TYPE_CHOICES,
        default='FORWARD'
    )
    status = models.CharField(
        max_length=30,
        choices=SHIPMENT_STATUS_CHOICES,
        default='CREATED'
    )
    previous_status = models.CharField(max_length=30, blank=True)

    # Package details
    weight_declared_g = models.IntegerField(default=0)  # grams
    weight_billed_g = models.IntegerField(default=0)  # Actual weight from carrier
    weight_volumetric_g = models.IntegerField(default=0)  # Volumetric weight
    dimensions_cm = models.JSONField(default=dict)  # {"l": 10, "w": 10, "h": 5}

    # Items in this shipment (for split shipments)
    item_count = models.IntegerField(default=0)
    item_skus_json = models.JSONField(default=list)

    # Financial
    shipping_cost_estimated_paise = models.IntegerField(default=0)
    shipping_cost_billed_paise = models.IntegerField(default=0)
    cod_charge_paise = models.IntegerField(default=0)

    # Documents
    label_url = models.URLField(max_length=1000, blank=True)
    label_data = models.TextField(blank=True)  # Base64 encoded label
    manifest_url = models.URLField(max_length=1000, blank=True)

    # Timestamps
    label_generated_at = models.DateTimeField(null=True, blank=True)
    pickup_scheduled_at = models.DateTimeField(null=True, blank=True)
    picked_up_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    rto_delivered_at = models.DateTimeField(null=True, blank=True)

    # POD (Proof of Delivery)
    pod_received = models.BooleanField(default=False)
    pod_url = models.URLField(max_length=1000, blank=True)
    pod_signature_url = models.URLField(max_length=1000, blank=True)
    pod_recipient_name = models.CharField(max_length=255, blank=True)

    # Return shipment (for RTO)
    return_shipment = models.ForeignKey(
        'self',
        null=True,
        blank=True,
        on_delete=SET_NULL,
        related_name='forward_shipment'
    )

    # Meta
    carrier_response_json = models.JSONField(default=dict)  # Raw API response
    tracking_synced_at = models.DateTimeField(null=True, blank=True)

    # E-Waybill fields (COMPLY-008)
    ewb_number = models.CharField(
        max_length=30, blank=True, db_index=True,
        help_text='NIC e-waybill number',
    )
    ewb_valid_from = models.DateTimeField(null=True, blank=True, help_text='EWB validity start')
    ewb_valid_until = models.DateTimeField(null=True, blank=True, help_text='EWB validity end')
    ewb_generated_at = models.DateTimeField(null=True, blank=True)
    ewb_status = models.CharField(
        max_length=20,
        choices=[
            ('NOT_REQUIRED', 'Not Required'),
            ('PENDING', 'Pending Generation'),
            ('GENERATED', 'Generated'),
            ('CANCELLED', 'Cancelled'),
            ('FAILED', 'Failed'),
        ],
        default='NOT_REQUIRED',
        db_index=True,
    )

    class Meta:
        app_label = 'nexus_logistics'
        ordering = ['-created_at']
        indexes = [
            Index(fields=['tenant', 'status']),
            Index(fields=['tenant', 'carrier']),
            Index(fields=['tenant', 'order']),
            Index(fields=['awb']),
            Index(fields=['status', 'tracking_synced_at']),
        ]

    def __str__(self):
        return f"{self.awb} - {self.status}"


class ShipmentEvent(NexusBaseModel):
    """
    Individual tracking events from carrier webhooks/APIs.
    Immutable record of every scan/update.
    """
    EVENT_TYPE_CHOICES = [
        ('PICKUP', 'Pickup'),
        ('IN_TRANSIT', 'In Transit'),
        ('OUT_FOR_DELIVERY', 'Out for Delivery'),
        ('DELIVERED', 'Delivered'),
        ('NDR', 'Non-Delivery Report'),
        ('RTO', 'Return to Origin'),
        ('EXCEPTION', 'Exception'),
        ('MANIFESTED', 'Manifested'),
    ]

    shipment = models.ForeignKey(
        Shipment,
        on_delete=CASCADE,
        related_name='events'
    )
    event_type = models.CharField(max_length=30, choices=EVENT_TYPE_CHOICES)
    event_code = models.CharField(max_length=50, blank=True)  # Carrier-specific code
    event_description = models.CharField(max_length=500)

    # Location
    location = models.CharField(max_length=255, blank=True)
    city = models.CharField(max_length=100, blank=True)
    state = models.CharField(max_length=100, blank=True)
    pincode = models.CharField(max_length=10, blank=True)

    # Timestamps
    event_timestamp = models.DateTimeField()  # When carrier recorded it
    synced_at = models.DateTimeField(auto_now_add=True)

    # Raw data
    raw_payload = models.JSONField(default=dict)

    class Meta:
        app_label = 'nexus_logistics'
        ordering = ['-event_timestamp']
        indexes = [
            Index(fields=['shipment', 'event_timestamp']),
        ]

    def __str__(self):
        return f"{self.shipment.awb} - {self.event_type} at {self.location}"

    def save(self, *args, **kwargs):
        # Allow initial creation but block updates
        # Check if this is an update by seeing if the pk exists in the database
        if self.pk and ShipmentEvent.objects.filter(pk=self.pk).exists():
            raise IntegrityError("ShipmentEvent records are immutable.")
        super().save(*args, **kwargs)


class Manifest(NexusBaseModel):
    """
    A manifest groups multiple shipments for carrier pickup.
    Think of it as a "delivery manifest" handed to the pickup agent.
    """
    STATUS_CHOICES = [
        ('OPEN', 'Open - Accepting Shipments'),
        ('PRINTED', 'Printed'),
        ('CLOSED', 'Closed - Pickup Scheduled'),
        ('PICKED_UP', 'Picked Up'),
    ]

    carrier = models.ForeignKey(
        Carrier,
        on_delete=PROTECT,
        related_name='manifests'
    )
    manifest_number = models.CharField(max_length=50, db_index=True)
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='OPEN'
    )

    # Shipments in this manifest
    shipments = models.ManyToManyField(Shipment, related_name='manifests')
    shipment_count = models.IntegerField(default=0)

    # Financial summary
    total_cod_value_paise = models.IntegerField(default=0)
    total_weight_declared_g = models.IntegerField(default=0)

    # Pickup
    pickup_date = models.DateField(null=True, blank=True)
    pickup_address = models.JSONField(null=True, blank=True)
    pickup_reference = models.CharField(max_length=100, blank=True)

    # Documents
    manifest_pdf_url = models.URLField(max_length=1000, blank=True)

    # Timestamps
    printed_at = models.DateTimeField(null=True, blank=True)
    printed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=SET_NULL,
        related_name='+'
    )
    closed_at = models.DateTimeField(null=True, blank=True)
    picked_up_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_logistics'
        verbose_name_plural = 'Manifests'
        ordering = ['-created_at']
        unique_together = ('tenant', 'manifest_number')

    def __str__(self):
        return f"Manifest {self.manifest_number} - {self.carrier.name} ({self.shipment_count} shipments)"

    def update_counts(self):
        """Recalculate shipment count and totals."""
        self.shipment_count = self.shipments.count()
        self.total_weight_declared_g = sum(
            s.weight_declared_g for s in self.shipments.all()
        )
        self.save(update_fields=['shipment_count', 'total_weight_declared_g'])


class NDR(NexusBaseModel):
    """
    Non-Delivery Report (NDR) - failed delivery attempts.
    Triggers AI analysis for resolution.
    """
    STATUS_CHOICES = [
        ('OPEN', 'Open'),
        ('UNDER_REVIEW', 'Under Review'),
        ('SCHEDULED', 'Reattempt Scheduled'),
        ('CONVERTED', 'Converted to RTO'),
        ('RESOLVED', 'Resolved - Delivered'),
        ('CLOSED', 'Closed'),
    ]

    REASON_CHOICES = [
        ('CUSTOMER_NOT_AVAILABLE', 'Customer Not Available'),
        ('CUSTOMER_REFUSED', 'Customer Refused'),
        ('ADDRESS_INCORRECT', 'Address Incorrect'),
        ('ADDRESS_INCOMPLETE', 'Address Incomplete'),
        ('PHONE_NOT_REACHABLE', 'Phone Not Reachable'),
        ('PREMISES_CLOSED', 'Premises Closed'),
        ('COD_AMOUNT_ISSUE', 'COD Amount Issue'),
        ('CUSTOMER_WANTS_OPEN', 'Customer Wants Open Delivery'),
        ('DAMAGE_IN_TRANSIT', 'Damage in Transit'),
        ('OTHER', 'Other'),
    ]

    shipment = models.ForeignKey(
        Shipment,
        on_delete=CASCADE,
        related_name='ndrs'
    )
    attempt_number = models.IntegerField(default=1)

    # NDR Details
    status = models.CharField(
        max_length=30,
        choices=STATUS_CHOICES,
        default='OPEN'
    )
    reason = models.CharField(max_length=50, choices=REASON_CHOICES)
    reason_description = models.TextField(blank=True)
    customer_response = models.TextField(blank=True)

    # AI Analysis (Zeron)
    ai_verdict = models.CharField(max_length=50, blank=True)
    ai_confidence = models.FloatField(default=0)
    ai_reasoning = models.TextField(blank=True)
    ai_recommended_action = models.CharField(max_length=50, blank=True)
    ai_flags_json = models.JSONField(default=list)

    # Resolution
    operator_action = models.CharField(max_length=50, blank=True)
    operator_notes = models.TextField(blank=True)
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=SET_NULL,
        related_name='+'
    )
    resolved_at = models.DateTimeField(null=True, blank=True)

    # Reattempt scheduling
    reattempt_date = models.DateField(null=True, blank=True)
    reattempt_timeslot = models.CharField(max_length=50, blank=True)

    # Timestamps
    reported_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = 'nexus_logistics'
        verbose_name = 'NDR'
        verbose_name_plural = 'NDRs'
        ordering = ['-created_at']
        unique_together = ('tenant', 'shipment', 'attempt_number')

    def __str__(self):
        return f"NDR #{self.attempt_number} for {self.shipment.awb} - {self.reason}"


class CarrierRoutingRule(NexusBaseModel):
    """
    Rules for automatically selecting carriers based on order attributes.
    Evaluated in priority order; first match wins.
    """
    CONDITION_OPERATOR_CHOICES = [
        ('AND', 'All conditions must match'),
        ('OR', 'Any condition can match'),
    ]

    name = models.CharField(max_length=255)
    priority = models.IntegerField(default=0, help_text='Lower number = higher priority')
    is_active = models.BooleanField(default=True)

    # Target carrier
    carrier = models.ForeignKey(
        Carrier,
        on_delete=PROTECT,
        related_name='routing_rules'
    )

    # Conditions (stored as JSON for flexibility)
    conditions_json = models.JSONField(
        default=dict,
        help_text='''
        Example conditions:
        {
            "payment_method": "COD",
            "weight_g": {"min": 0, "max": 5000},
            "pincode_prefix": ["40", "41", "42"],
            "declared_value_paise": {"max": 500000},
            "category": ["electronics", "fashion"],
            "is_b2b": false
        }
        '''
    )
    condition_operator = models.CharField(
        max_length=10,
        choices=CONDITION_OPERATOR_CHOICES,
        default='AND'
    )

    # Override settings
    force_carrier = models.BooleanField(
        default=False,
        help_text='If true, skip all other rules'
    )
    service_type = models.CharField(
        max_length=50,
        blank=True,
        help_text='e.g., "express", "standard", "same_day"'
    )

    class Meta:
        app_label = 'nexus_logistics'
        ordering = ['priority', 'created_at']
        verbose_name_plural = 'Carrier Routing Rules'

    def __str__(self):
        return f"{self.name} ({self.carrier.name}) - P{self.priority}"

    def evaluate(self, order_data: dict) -> bool:
        """
        Evaluate if this rule matches the given order data.
        Returns True if all/any conditions match.
        """
        conditions = self.conditions_json
        if not conditions:
            return True  # No conditions = always matches

        results = []

        for key, expected in conditions.items():
            actual = order_data.get(key)

            if isinstance(expected, dict):
                # Range conditions
                if 'min' in expected and actual is not None:
                    results.append(actual >= expected['min'])
                if 'max' in expected and actual is not None:
                    results.append(actual <= expected['max'])
            elif isinstance(expected, list):
                # In-list conditions
                results.append(actual in expected)
            else:
                # Exact match
                results.append(actual == expected)

        if not results:
            return True

        if self.condition_operator == 'AND':
            return all(results)
        else:  # OR
            return any(results)


class RateCard(NexusBaseModel):
    """
    Carrier rate card for shipping cost calculation.
    Zone-based: base_rate + additional per 500g slab.
    Used by CarrierRoutingService.estimate_cost() for carrier selection scoring.
    """
    ZONE_CHOICES = [
        ('LOCAL', 'Local (same city)'),
        ('ZONE_A', 'Zone A (same state)'),
        ('ZONE_B', 'Zone B (neighbouring state)'),
        ('ZONE_C', 'Zone C (national)'),
        ('ZONE_D', 'Zone D (remote)'),
    ]
    SERVICE_TYPE_CHOICES = [
        ('STANDARD', 'Standard'), ('EXPRESS', 'Express'),
        ('SAME_DAY', 'Same Day'), ('OVERNIGHT', 'Overnight'),
    ]

    carrier = models.ForeignKey(Carrier, on_delete=CASCADE, related_name='rate_cards')
    zone = models.CharField(max_length=10, choices=ZONE_CHOICES)
    service_type = models.CharField(max_length=15, choices=SERVICE_TYPE_CHOICES, default='STANDARD')
    max_weight_g = models.IntegerField(default=500)
    base_rate_paise = models.IntegerField(help_text='Flat charge up to max_weight_g')
    additional_per_500g_paise = models.IntegerField(default=0)
    cod_charge_paise = models.IntegerField(default=0)
    fuel_surcharge_pct = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        app_label = 'nexus_logistics'
        unique_together = ('tenant', 'carrier', 'zone', 'service_type', 'max_weight_g')
        ordering = ['zone', 'service_type', 'max_weight_g']

    def calculate_cost(self, weight_g: int, is_cod: bool = False) -> int:
        """Returns total shipping cost in paise for given weight."""
        slabs_beyond_base = max(0, (weight_g - self.max_weight_g + 499) // 500)
        base = self.base_rate_paise + (slabs_beyond_base * self.additional_per_500g_paise)
        cod  = self.cod_charge_paise if is_cod else 0
        fuel = int(base * float(self.fuel_surcharge_pct) / 100)
        return base + cod + fuel

    def __str__(self):
        return f'{self.carrier.code} {self.zone} {self.service_type}: {self.base_rate_paise}p'
