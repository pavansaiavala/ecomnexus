"""
Abstract carrier adapter. Every carrier integration (Delhivery, Bluedart,
Shiprocket, etc.) implements this interface. Higher layers (rate shopping,
order fulfilment, tracking ingest) speak only to this interface.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import date, datetime
from typing import List, Optional
from uuid import UUID


SHIPMENT_STATUSES = [
    'PENDING',              # AWB generated, not yet picked up
    'PICKUP_SCHEDULED',
    'PICKED_UP',
    'IN_TRANSIT',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'UNDELIVERED_NDR',
    'RTO_INITIATED',
    'RTO_IN_TRANSIT',
    'RTO_DELIVERED',
    'LOST',
    'DAMAGED',
    'CANCELLED',
]


@dataclass
class Address:
    line1: str
    city: str
    state: str
    pincode: str
    country: str = 'IN'
    line2: str = ''
    landmark: str = ''
    name: str = ''
    phone: str = ''
    email: str = ''


@dataclass
class Dimensions:
    length_cm: int
    width_cm: int
    height_cm: int


@dataclass
class ShipmentItem:
    sku: str
    name: str
    quantity: int
    unit_price_paise: int
    hsn_code: str = ''


@dataclass
class ShipmentRequest:
    order_id: str
    tenant_id: str
    pickup_address: Address
    drop_address: Address
    package_weight_grams: int
    package_dimensions_cm: Dimensions
    declared_value_paise: int
    cod_amount_paise: int           # 0 for prepaid
    service_type: str                # 'STANDARD' | 'EXPRESS' | 'SURFACE'
    items: List[ShipmentItem]
    reference_number: str
    seller_invoice_number: Optional[str] = None
    fragile: bool = False
    insurance_required: bool = False


@dataclass
class ShipmentResponse:
    awb: str
    carrier_shipment_id: str
    label_url: str
    label_format: str               # 'PDF' | 'ZPL' | 'PNG'
    estimated_delivery_date: Optional[date]
    freight_charge_paise: int
    cod_charge_paise: int
    insurance_charge_paise: int
    total_charge_paise: int
    raw_response: dict = field(default_factory=dict)


@dataclass
class TrackingUpdate:
    awb: str
    status: str                     # canonical, see SHIPMENT_STATUSES
    status_description: str
    timestamp: datetime
    location: Optional[str] = None
    ndr_reason: Optional[str] = None
    raw_payload: dict = field(default_factory=dict)


@dataclass
class ServiceabilityResult:
    serviceable: bool
    estimated_days: Optional[int] = None
    reason: Optional[str] = None
    cod_available: bool = False
    prepaid_available: bool = True
    raw_payload: dict = field(default_factory=dict)


@dataclass
class RateQuote:
    carrier_code: str
    service_type: str
    freight_paise: int
    cod_charge_paise: int
    estimated_days: int
    total_paise: int
    raw_payload: dict = field(default_factory=dict)


@dataclass
class CancelResult:
    success: bool
    reason: str = ''
    raw_payload: dict = field(default_factory=dict)


@dataclass
class HealthStatus:
    healthy: bool
    latency_ms: Optional[int] = None
    error: Optional[str] = None
    checked_at: Optional[datetime] = None


@dataclass
class ManifestResult:
    manifest_number: str
    pdf_url: str
    shipment_count: int
    total_cod_value_paise: int
    generated_at: datetime
    raw_payload: dict = field(default_factory=dict)


@dataclass
class PickupResult:
    pickup_id: str
    scheduled_date: date
    success: bool
    raw_payload: dict = field(default_factory=dict)


@dataclass
class CODRemittanceRecord:
    awb: str
    remittance_number: str
    remittance_date: date
    order_cod_amount_paise: int
    remitted_amount_paise: int
    shortfall_paise: int
    deduction_reason: str = ''
    raw_payload: dict = field(default_factory=dict)


class AbstractCarrierAdapter(ABC):
    """Implement this per carrier."""

    carrier_code: str                # 'DELHIVERY', 'BLUEDART', 'SHIPROCKET', etc.
    supports_cod: bool = True
    supports_reverse_pickup: bool = True
    supports_international: bool = False
    max_weight_grams: int = 30_000
    rate_limit_per_minute: int = 60

    # Map of carrier-native status codes to canonical statuses.
    # Subclasses must populate this.
    STATUS_MAP: dict = {}

    def __init__(self, connection):
        self.connection = connection

    # --- Pre-flight ---

    @abstractmethod
    def check_serviceability(
        self,
        pickup_pincode: str,
        drop_pincode: str,
        weight_g: int,
        cod: bool,
    ) -> ServiceabilityResult: ...

    @abstractmethod
    def get_rate(self, request: ShipmentRequest) -> RateQuote: ...

    # --- Shipping ---

    @abstractmethod
    def create_shipment(self, request: ShipmentRequest) -> ShipmentResponse: ...

    @abstractmethod
    def cancel_shipment(self, awb: str, reason: str = '') -> CancelResult: ...

    @abstractmethod
    def create_reverse_pickup(self, request: ShipmentRequest) -> ShipmentResponse: ...

    # --- Tracking ---

    @abstractmethod
    def fetch_tracking(self, awb: str) -> List[TrackingUpdate]: ...

    @abstractmethod
    def parse_tracking_webhook(self, payload: dict) -> List[TrackingUpdate]: ...

    @abstractmethod
    def verify_webhook(self, headers: dict, body: bytes) -> bool: ...

    # --- Fleet ops ---

    @abstractmethod
    def download_manifest(self, date: date) -> ManifestResult: ...

    @abstractmethod
    def schedule_pickup(self, pickup_date: date, awbs: List[str]) -> PickupResult: ...

    # --- Finance ---

    @abstractmethod
    def get_cod_remittance(self, date_from: date, date_to: date) -> List[CODRemittanceRecord]: ...

    # --- Monitoring ---

    @abstractmethod
    def health_check(self) -> HealthStatus: ...

    # --- Utilities (default implementations) ---

    def canonicalize_status(self, carrier_status: str) -> str:
        """Translate carrier-native status to canonical status code."""
        return self.STATUS_MAP.get(carrier_status, 'IN_TRANSIT')
