"""
Abstract channel adapter. Every e-commerce channel integration implements this.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from typing import Iterator, List, Optional


@dataclass
class ChannelAddress:
    name: str
    line1: str
    city: str
    state: str
    pincode: str
    country: str = 'IN'
    line2: str = ''
    phone: str = ''
    email: str = ''


@dataclass
class ChannelCustomer:
    channel_customer_id: str
    name: str
    email: str = ''
    phone: str = ''


@dataclass
class ChannelLineItem:
    channel_sku: str
    name: str
    quantity: int
    unit_price_paise: int
    tax_paise: int = 0
    discount_paise: int = 0
    channel_variant_id: str = ''
    channel_listing_id: str = ''


@dataclass
class ChannelOrder:
    """Canonical order shape — every adapter normalises to this."""
    channel_order_id: str
    order_number: str
    placed_at: datetime
    customer: ChannelCustomer
    line_items: List[ChannelLineItem]
    shipping_address: ChannelAddress
    billing_address: ChannelAddress
    payment_method: str
    payment_status: str
    subtotal_paise: int
    shipping_paise: int
    tax_paise: int
    discount_paise: int
    grand_total_paise: int
    channel_fulfillment: str               # 'SELLER_FULFILLED' | 'CHANNEL_FULFILLED'
    channel_metadata: dict = field(default_factory=dict)
    raw_payload: dict = field(default_factory=dict)


@dataclass
class ChannelReturn:
    channel_return_id: str
    channel_order_id: str
    reason: str
    line_items: List[ChannelLineItem]
    initiated_at: datetime
    status: str
    raw_payload: dict = field(default_factory=dict)


@dataclass
class ChannelRefund:
    channel_order_id: str
    amount_paise: int
    reason: str
    line_items: List[ChannelLineItem] = field(default_factory=list)


@dataclass
class ChannelInventoryUpdate:
    channel_sku: str
    available_qty: int
    warehouse_code: Optional[str] = None
    price_paise: Optional[int] = None


@dataclass
class ChannelPriceUpdate:
    channel_sku: str
    price_paise: int
    compare_at_price_paise: Optional[int] = None


@dataclass
class ChannelFulfillment:
    channel_order_id: str
    awb: str
    carrier: str
    tracking_url: str
    shipped_at: datetime
    line_items: List[ChannelLineItem] = field(default_factory=list)


@dataclass
class PushResult:
    success: bool
    response_status: Optional[int] = None
    response_body: dict = field(default_factory=dict)
    error: Optional[str] = None


@dataclass
class WebhookRegistration:
    event_type: str
    url: str
    secret: str = ''


@dataclass
class HealthStatus:
    healthy: bool
    latency_ms: Optional[int] = None
    error: Optional[str] = None
    checked_at: Optional[datetime] = None


class AbstractChannelAdapter(ABC):
    """Every channel subclasses this."""

    channel_code: str
    supports_webhooks: bool = True
    supports_inventory_push: bool = True
    supports_price_push: bool = False
    supports_fulfillment_push: bool = True
    supports_refund_push: bool = True
    rate_limit_per_minute: int = 60

    def __init__(self, connection):
        self.connection = connection

    # === Inbound ===

    @abstractmethod
    def verify_webhook(self, headers: dict, body: bytes) -> bool: ...

    @abstractmethod
    def parse_order_webhook(self, payload: dict) -> ChannelOrder: ...

    @abstractmethod
    def parse_return_webhook(self, payload: dict) -> ChannelReturn: ...

    @abstractmethod
    def fetch_order(self, channel_order_id: str) -> ChannelOrder: ...

    @abstractmethod
    def backfill_orders(self, since: datetime, until: datetime) -> Iterator[ChannelOrder]: ...

    # === Outbound ===

    @abstractmethod
    def push_inventory(self, updates: List[ChannelInventoryUpdate]) -> PushResult: ...

    @abstractmethod
    def push_fulfillment(self, fulfillment: ChannelFulfillment) -> PushResult: ...

    @abstractmethod
    def push_refund(self, refund: ChannelRefund) -> PushResult: ...

    @abstractmethod
    def push_price(self, updates: List[ChannelPriceUpdate]) -> PushResult: ...

    @abstractmethod
    def cancel_order(self, channel_order_id: str, reason: str) -> PushResult: ...

    # === Metadata ===

    @abstractmethod
    def health_check(self) -> HealthStatus: ...

    @abstractmethod
    def register_webhooks(self, callback_url: str) -> List[WebhookRegistration]: ...
