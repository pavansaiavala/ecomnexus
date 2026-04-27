"""
Instagram Shopping API adapter.

Instagram Shopping uses the same catalog backend as Facebook Commerce.
Orders flow through Facebook Commerce Manager or in-app checkout.

API Base: https://graph.facebook.com/v18.0/
Auth: Page Access Token (same as Facebook)
Docs: https://developers.facebook.com/docs/instagram-shopping-api
"""
from __future__ import annotations

import logging
from typing import Iterator, List

from apps.nexus_channels.adapters.base import (
    ChannelOrder,
    ChannelProductPayload,
    HealthStatus,
    PushResult,
)
from apps.nexus_channels.adapters.facebook import FacebookAdapter

logger = logging.getLogger(__name__)


class InstagramAdapter(FacebookAdapter):
    """Instagram Shopping adapter — delegates catalog operations to Facebook."""

    channel_code = 'INSTAGRAM'
    supports_webhooks = True
    supports_inventory_push = True
    supports_price_push = True
    supports_fulfillment_push = True
    supports_refund_push = False
    supports_product_push = True
    rate_limit_per_minute = 200

    def backfill_orders(self, since, until) -> Iterator[ChannelOrder]:
        """
        Instagram orders are surfaced via Facebook Commerce Manager.
        Delegate to the shared Facebook commerce orders endpoint.
        """
        if not self.commerce_account_id:
            logger.warning('Instagram commerce_account_id not configured')
            return
        yield from super().backfill_orders(since, until)

    def push_products(self, products: List[ChannelProductPayload]) -> List[PushResult]:
        """
        Push products to the shared catalog.
        Instagram requires products to be approved for Shopping.
        """
        results = super().push_products(products)
        for product, result in zip(products, results):
            if result.success:
                logger.info(
                    'Product %s pushed to Instagram catalog; ensure tagging eligibility in Commerce Manager',
                    product.channel_sku,
                )
        return results

    def health_check(self) -> HealthStatus:
        """Check Instagram Shopping API health via IG Business Account."""
        if not self.access_token:
            return HealthStatus(healthy=False, error='Access token not configured')
        from datetime import datetime, timezone as tz
        start = datetime.now()
        try:
            from apps.nexus_channels.adapters.facebook import requests
            resp = self._request('GET', '/me')
            latency_ms = int((datetime.now() - start).total_seconds() * 1000)
            if resp.status_code == 200:
                return HealthStatus(
                    healthy=True,
                    latency_ms=latency_ms,
                    checked_at=datetime.now(tz.utc),
                )
            return HealthStatus(
                healthy=False,
                latency_ms=latency_ms,
                error=f'HTTP {resp.status_code}',
                checked_at=datetime.now(tz.utc),
            )
        except requests.exceptions.Timeout:
            latency_ms = int((datetime.now() - start).total_seconds() * 1000)
            return HealthStatus(
                healthy=False,
                latency_ms=latency_ms,
                error='Request timeout',
                checked_at=datetime.now(tz.utc),
            )
        except Exception as e:
            latency_ms = int((datetime.now() - start).total_seconds() * 1000)
            return HealthStatus(
                healthy=False,
                latency_ms=latency_ms,
                error=str(e)[:200],
                checked_at=datetime.now(tz.utc),
            )
