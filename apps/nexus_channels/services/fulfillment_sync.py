"""
Fulfillment Sync Service (Outbound).

Listens for shipment creation in Nexus and pushes tracking updates
to the originating channel.
"""
from __future__ import annotations

import logging
from datetime import datetime
from typing import Optional

from django.db import models

from apps.nexus_channels.adapters.base import ChannelFulfillment, ChannelLineItem, PushResult
from apps.nexus_channels.models import ChannelConnection, ChannelSKUMapping
from apps.nexus_channels.services.sync_logger import SyncLogger, set_correlation_id

logger = logging.getLogger(__name__)


class FulfillmentSyncService:
    """Push fulfillment/tracking updates to channels."""

    def __init__(self, tenant):
        self.tenant = tenant

    def push_fulfillment(
        self,
        order_id: str,
        channel_order_id: Optional[str] = None,
        channel_code: Optional[str] = None,
    ) -> dict:
        """
        Push fulfillment update for an order.

        Either provide channel_order_id + channel_code, or we'll look them up
        from the Nexus Order.
        """
        cid = set_correlation_id()

        # 1. Resolve channel info
        if not channel_order_id or not channel_code:
            channel_order_id, channel_code = self._resolve_channel_info(order_id)

        if not channel_order_id or not channel_code:
            logger.error("[%s] Cannot resolve channel info for order %s", cid, order_id)
            return {'status': 'failed', 'reason': 'channel_not_found'}

        # 2. Get connection
        conn = ChannelConnection.objects.filter(
            tenant=self.tenant,
            channel_code=channel_code,
            status='ACTIVE',
        ).first()
        if not conn:
            return {'status': 'failed', 'reason': 'no_active_connection'}

        adapter_class = self._get_adapter_class(channel_code)
        if not adapter_class or not getattr(adapter_class, 'supports_fulfillment_push', False):
            return {'status': 'skipped', 'reason': 'channel_does_not_support_fulfillment'}

        adapter = adapter_class(conn)
        sync_logger = SyncLogger(conn)

        try:
            # 3. Build fulfillment data
            fulfillment = self._build_fulfillment(order_id, channel_order_id)

            # 4. Push to channel
            logger.info("[%s] Pushing fulfillment for %s to %s", cid, channel_order_id, channel_code)
            result = adapter.push_fulfillment(fulfillment)

            # 5. Log
            sync_logger.log_push(
                push_type='FULFILLMENT',
                entity_id=order_id,
                request_payload={
                    'order_id': order_id,
                    'channel_order_id': channel_order_id,
                    'awb': fulfillment.awb,
                    'carrier': fulfillment.carrier,
                },
                response_status=result.response_status,
                response_body=result.response_body,
                success=result.success,
                error_message=result.error or '',
            )

            # 6. Update order line items
            if result.success:
                self._mark_items_fulfilled(order_id)

            return {
                'status': 'success' if result.success else 'failed',
                'error': result.error,
            }

        except Exception as exc:
            logger.exception("[%s] Fulfillment push failed: %s", cid, exc)
            sync_logger.log_push(
                push_type='FULFILLMENT',
                entity_id=order_id,
                success=False,
                error_message=str(exc)[:2000],
            )
            return {'status': 'failed', 'reason': str(exc)}

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    def _resolve_channel_info(self, order_id: str) -> tuple:
        """Lookup channel_order_id and channel_code from Nexus Order."""
        try:
            from apps.nexus_orders.models import Order
            order = Order.objects.get(id=order_id, tenant=self.tenant)
            return order.external_order_id, order.channel
        except Exception:
            return None, None

    def _build_fulfillment(self, order_id: str, channel_order_id: str) -> ChannelFulfillment:
        """Build ChannelFulfillment from shipment data."""
        # Fetch shipment from nexus_logistics if available
        awb = ''
        carrier = ''
        tracking_url = ''
        shipped_at = datetime.utcnow()

        try:
            from apps.nexus_logistics.models import Shipment
            shipment = Shipment.objects.filter(order_id=order_id).first()
            if shipment:
                awb = shipment.awb or ''
                carrier = shipment.carrier or ''
                tracking_url = shipment.tracking_url or ''
                shipped_at = shipment.shipped_at or shipped_at
        except Exception:
            pass

        # Fallback: try to get from order metadata
        if not awb:
            try:
                from apps.nexus_orders.models import Order
                order = Order.objects.get(id=order_id)
                metadata = order.source_metadata or {}
                awb = metadata.get('awb', '')
                carrier = metadata.get('carrier', '')
            except Exception:
                pass

        # Build line items
        line_items = []
        try:
            from apps.nexus_orders.models import OrderLineItem
            for li in OrderLineItem.objects.filter(order_id=order_id):
                line_items.append(ChannelLineItem(
                    channel_sku=li.sku,
                    name=li.product_name,
                    quantity=li.quantity,
                    unit_price_paise=li.unit_price_paise,
                ))
        except Exception:
            pass

        return ChannelFulfillment(
            channel_order_id=channel_order_id,
            awb=awb,
            carrier=carrier,
            tracking_url=tracking_url,
            shipped_at=shipped_at,
            line_items=line_items,
        )

    def _mark_items_fulfilled(self, order_id: str):
        """Update fulfilled quantities on line items."""
        try:
            from apps.nexus_orders.models import OrderLineItem
            OrderLineItem.objects.filter(order_id=order_id).update(
                fulfilled_quantity=models.F('quantity')
            )
        except Exception as exc:
            logger.warning("Failed to mark items fulfilled for %s: %s", order_id, exc)

    def _get_adapter_class(self, channel_code: str):
        from apps.nexus_channels.adapters.registry import get_adapter
        return get_adapter(channel_code)
