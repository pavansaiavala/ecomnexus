"""
Carrier adapter registry. Each carrier integration subclasses AbstractCarrierAdapter.
"""
from .base import (
    AbstractCarrierAdapter,
    ShipmentRequest,
    ShipmentResponse,
    TrackingUpdate,
    ServiceabilityResult,
    RateQuote,
    CancelResult,
    HealthStatus,
    ManifestResult,
    PickupResult,
    CODRemittanceRecord,
    Address,
    Dimensions,
    ShipmentItem,
    SHIPMENT_STATUSES,
)

__all__ = [
    'AbstractCarrierAdapter',
    'ShipmentRequest',
    'ShipmentResponse',
    'TrackingUpdate',
    'ServiceabilityResult',
    'RateQuote',
    'CancelResult',
    'HealthStatus',
    'ManifestResult',
    'PickupResult',
    'CODRemittanceRecord',
    'Address',
    'Dimensions',
    'ShipmentItem',
    'SHIPMENT_STATUSES',
]
