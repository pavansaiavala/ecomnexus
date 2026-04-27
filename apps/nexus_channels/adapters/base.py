"""
Abstract channel adapter. Every e-commerce channel integration implements this.

Extended with:
  - CircuitBreakerMixin  : prevents cascade failures
  - HTTPMixin            : requests session with logging, correlation IDs
  - RetryMixin           : exponential backoff wrapper
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, Iterator, List, Optional

import requests

from apps.nexus_channels.adapters.circuit_breaker import CircuitBreaker
from apps.nexus_channels.services.rate_limiter import ChannelRateLimiter

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Data classes (canonical shapes)
# ---------------------------------------------------------------------------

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
class ChannelProductPayload:
    """Channel-specific product payload for create/update."""
    channel_sku: str
    name: str
    description: str
    price_paise: int
    compare_price_paise: Optional[int] = None
    images: List[str] = field(default_factory=list)
    attributes: dict = field(default_factory=dict)
    inventory_qty: Optional[int] = None
    category_id: Optional[str] = None
    channel_metadata: dict = field(default_factory=dict)


@dataclass
class PushResult:
    success: bool
    response_status: Optional[int] = None
    response_body: dict = field(default_factory=dict)
    error: Optional[str] = None
    channel_listing_id: Optional[str] = None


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


# ---------------------------------------------------------------------------
# Mixins
# ---------------------------------------------------------------------------

class CircuitBreakerMixin:
    """Adds circuit breaker to an adapter."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._circuit = CircuitBreaker(self.connection)

    def _check_circuit(self) -> bool:
        return self._circuit.allow_request()

    def _record_success(self) -> None:
        self._circuit.record_success()

    def _record_failure(self) -> None:
        self._circuit.record_failure()


class HTTPMixin:
    """Provides a requests.Session with timeout, logging, and correlation IDs."""

    DEFAULT_TIMEOUT = (10, 30)  # (connect, read)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._session: Optional[requests.Session] = None
        self._correlation_id: Optional[str] = None

    def _get_session(self) -> requests.Session:
        if self._session is None:
            self._session = requests.Session()
            self._session.headers.update({
                'Accept': 'application/json',
                'User-Agent': 'EcomNexus-IntegrationHub/1.0',
            })
        return self._session

    def _set_correlation_id(self, cid: str) -> None:
        self._correlation_id = cid
        if self._session:
            self._session.headers['X-Correlation-Id'] = cid

    def _request(
        self,
        method: str,
        url: str,
        **kwargs
    ) -> requests.Response:
        session = self._get_session()
        kwargs.setdefault('timeout', self.DEFAULT_TIMEOUT)
        start = time.time()
        try:
            resp = session.request(method, url, **kwargs)
            latency = int((time.time() - start) * 1000)
            logger.debug(
                "[%s] %s %s -> %d (%dms)",
                self._correlation_id or '-',
                method.upper(),
                url,
                resp.status_code,
                latency,
            )
            return resp
        except requests.RequestException as exc:
            latency = int((time.time() - start) * 1000)
            logger.warning(
                "[%s] %s %s FAILED after %dms: %s",
                self._correlation_id or '-',
                method.upper(),
                url,
                latency,
                exc,
            )
            raise


class RetryMixin:
    """Exponential backoff retry wrapper.

    Backoff intervals: 10s, 30s, 120s, 600s, 3600s
    """

    BACKOFF_SECONDS = [10, 30, 120, 600, 3600]
    MAX_RETRIES = 5

    def _with_retry(self, fn, *args, **kwargs):
        """Execute fn with exponential backoff on failure."""
        last_exc = None
        for attempt in range(self.MAX_RETRIES + 1):
            try:
                return fn(*args, **kwargs)
            except Exception as exc:
                last_exc = exc
                if attempt >= self.MAX_RETRIES:
                    break
                delay = self.BACKOFF_SECONDS[min(attempt, len(self.BACKOFF_SECONDS) - 1)]
                logger.warning(
                    "Retry %d/%d for %s after %ds: %s",
                    attempt + 1,
                    self.MAX_RETRIES,
                    fn.__name__,
                    delay,
                    exc,
                )
                time.sleep(delay)
        raise last_exc


# ---------------------------------------------------------------------------
# Abstract adapter
# ---------------------------------------------------------------------------

class AbstractChannelAdapter(ABC, CircuitBreakerMixin, HTTPMixin, RetryMixin):
    """Every channel subclasses this."""

    channel_code: str
    supports_webhooks: bool = True
    supports_inventory_push: bool = True
    supports_price_push: bool = False
    supports_fulfillment_push: bool = True
    supports_refund_push: bool = True
    supports_product_push: bool = True
    rate_limit_per_minute: int = 60

    def __init__(self, connection):
        # MRO handles mixin init chains
        self.connection = connection
        self.rate_limiter = ChannelRateLimiter(connection)
        super().__init__()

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

    # === Product catalog ===

    @abstractmethod
    def push_products(self, products: List[ChannelProductPayload]) -> List[PushResult]: ...

    @abstractmethod
    def fetch_products(self, limit: int = 50, offset: int = 0) -> List[ChannelProductPayload]: ...

    # === Metadata ===

    @abstractmethod
    def health_check(self) -> HealthStatus: ...

    @abstractmethod
    def register_webhooks(self, callback_url: str) -> List[WebhookRegistration]: ...

    # === Utility helpers ===

    def _hmac_verify(self, secret: str, body: bytes, header_hmac: str, digest: str = 'sha256') -> bool:
        """Verify HMAC-SHA256 (or other digest) signature."""
        expected = hmac.new(
            secret.encode('utf-8'),
            body,
            getattr(hashlib, digest, hashlib.sha256)
        ).hexdigest()
        return hmac.compare_digest(expected, header_hmac)

    def _check_rate_limit(self, endpoint: str) -> None:
        """Raise if rate limit exceeded (callers should catch and retry)."""
        status = self.rate_limiter.check(endpoint, self.rate_limit_per_minute)
        if not status.allowed:
            from time import sleep
            logger.warning(
                "Rate limit hit for %s:%s endpoint=%s, retry_after=%.1fs",
                self.connection.tenant_id,
                self.channel_code,
                endpoint,
                status.retry_after_seconds,
            )
            sleep(status.retry_after_seconds)
