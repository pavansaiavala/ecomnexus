"""
Stub adapters for channels not yet in MVP.

Each stub implements the full AbstractChannelAdapter interface but raises
NotImplementedError for all methods. This allows the registry to resolve
all channel codes and the sync engine to gracefully skip unimplemented channels.

To implement a channel:
  1. Create apps/nexus_channels/adapters/<channel>.py
  2. Implement all abstract methods
  3. Update registry.py to point to the new class
"""
from __future__ import annotations

from datetime import datetime
from typing import Iterator, List

from apps.nexus_channels.adapters.base import (
    AbstractChannelAdapter,
    ChannelAddress,
    ChannelCustomer,
    ChannelFulfillment,
    ChannelInventoryUpdate,
    ChannelLineItem,
    ChannelOrder,
    ChannelPriceUpdate,
    ChannelProductPayload,
    ChannelReturn,
    HealthStatus,
    PushResult,
    WebhookRegistration,
)


class _StubAdapter(AbstractChannelAdapter):
    """Base stub — all methods raise NotImplementedError."""

    supports_webhooks = False
    supports_inventory_push = False
    supports_price_push = False
    supports_fulfillment_push = False
    supports_refund_push = False
    supports_product_push = False
    rate_limit_per_minute = 60

    def verify_webhook(self, headers: dict, body: bytes) -> bool:
        raise NotImplementedError(f"{self.channel_code} adapter is a stub")

    def parse_order_webhook(self, payload: dict) -> ChannelOrder:
        raise NotImplementedError(f"{self.channel_code} adapter is a stub")

    def parse_return_webhook(self, payload: dict) -> ChannelReturn:
        raise NotImplementedError(f"{self.channel_code} adapter is a stub")

    def fetch_order(self, channel_order_id: str) -> ChannelOrder:
        raise NotImplementedError(f"{self.channel_code} adapter is a stub")

    def backfill_orders(self, since: datetime, until: datetime) -> Iterator[ChannelOrder]:
        raise NotImplementedError(f"{self.channel_code} adapter is a stub")

    def push_inventory(self, updates: List[ChannelInventoryUpdate]) -> PushResult:
        raise NotImplementedError(f"{self.channel_code} adapter is a stub")

    def push_fulfillment(self, fulfillment: ChannelFulfillment) -> PushResult:
        raise NotImplementedError(f"{self.channel_code} adapter is a stub")

    def push_refund(self, refund) -> PushResult:
        raise NotImplementedError(f"{self.channel_code} adapter is a stub")

    def push_price(self, updates: List[ChannelPriceUpdate]) -> PushResult:
        raise NotImplementedError(f"{self.channel_code} adapter is a stub")

    def cancel_order(self, channel_order_id: str, reason: str) -> PushResult:
        raise NotImplementedError(f"{self.channel_code} adapter is a stub")

    def push_products(self, products: List[ChannelProductPayload]) -> List[PushResult]:
        raise NotImplementedError(f"{self.channel_code} adapter is a stub")

    def fetch_products(self, limit: int = 50, offset: int = 0) -> List[ChannelProductPayload]:
        raise NotImplementedError(f"{self.channel_code} adapter is a stub")

    def health_check(self) -> HealthStatus:
        return HealthStatus(healthy=False, error="Adapter not implemented", checked_at=datetime.utcnow())

    def register_webhooks(self, callback_url: str) -> List[WebhookRegistration]:
        raise NotImplementedError(f"{self.channel_code} adapter is a stub")


# ------------------------------------------------------------------
# Individual stubs with API documentation links
# ------------------------------------------------------------------

class WebflowAdapter(_StubAdapter):
    """
    Webflow Ecommerce API adapter (stub).

    API: https://api.webflow.com/v2/
    Auth: Bearer Token
    Docs: https://developers.webflow.com/data/reference/ecommerce
    """
    channel_code = 'WEBFLOW'
    supports_webhooks = True
    supports_product_push = True
    supports_inventory_push = True


class WooCommerceAdapter(_StubAdapter):
    """
    WooCommerce REST API adapter (stub).

    API: https://{store-domain}/wp-json/wc/v3/
    Auth: Consumer Key + Consumer Secret (Basic Auth)
    Docs: https://woocommerce.github.io/woocommerce-rest-api-docs/
    Notes: The WooCommerce bridge (PHP plugin) handles the integration.
           This Django adapter is a stub for direct API access.
    """
    channel_code = 'WOOCOMMERCE'
    supports_webhooks = True
    supports_product_push = True
    supports_inventory_push = True
    supports_fulfillment_push = True


class FacebookAdapter(_StubAdapter):
    """
    Facebook/Meta Commerce API adapter (stub).

    API: https://graph.facebook.com/v18.0/
    Auth: Page Access Token + System User Token
    Docs: https://developers.facebook.com/docs/commerce-manager/catalog-api
    Notes: Daily full catalog refresh + real-time incremental updates.
           Product disapproval handling. Dynamic ads pixel correlation.
    """
    channel_code = 'FACEBOOK'
    supports_webhooks = True
    supports_product_push = True


class InstagramAdapter(_StubAdapter):
    """
    Instagram Shopping API adapter (stub).

    API: Same as Facebook (shared catalog)
    Auth: Page Access Token
    Notes: Product Tagging API. Business account + catalog connection required.
           Checkout eligibility per region.
    """
    channel_code = 'INSTAGRAM'
    supports_webhooks = True
    supports_product_push = True


class SnapdealAdapter(_StubAdapter):
    """
    SnapDeal Seller API adapter (stub).

    Notes: Seller panel integration. Limited public API documentation.
    """
    channel_code = 'SNAPDEAL'
    supports_webhooks = False
    supports_inventory_push = True
