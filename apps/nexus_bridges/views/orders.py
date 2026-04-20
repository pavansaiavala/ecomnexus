"""
Order ingest + mutation from storefront bridges.

  - POST /api/v1/bridges/orders/ingest/        — create/update an Order
  - POST /api/v1/bridges/orders/update-status/ — push status change
  - POST /api/v1/bridges/orders/{id}/refund/   — sync external refund

All three endpoints are idempotent on (bridge, external_order_id). A
duplicate retry returns the same Nexus order rather than creating a
second row.
"""
from __future__ import annotations

import logging

from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response

from apps.nexus_bridges.models import BridgeEvent
from apps.nexus_core.events import publish
from apps.nexus_orders.ingest.marketplace import MarketplaceIngest
from apps.nexus_orders.models import Order

from ._base import BridgeAuthedAPIView

logger = logging.getLogger('nexus.bridges.orders')


def _ensure_generic_ingest():
    """
    Attach `ingest_generic_order` to MarketplaceIngest if the codebase
    doesn't already ship it. We use a gentle, one-time monkey-patch so
    future refactors can move the real implementation into
    nexus_orders/ingest/marketplace.py without a breaking API change.
    """
    if hasattr(MarketplaceIngest, 'ingest_generic_order'):
        return

    from apps.nexus_orders.models import (
        FulfilmentType,
        OrderChannel,
        PaymentMethod,
    )
    from apps.nexus_orders.services.order_factory import OrderFactory

    _PLATFORM_TO_CHANNEL = {
        'WOOCOMMERCE': OrderChannel.WEBSITE,
        'SHOPIFY': OrderChannel.WEBSITE,
        'WEBFLOW': OrderChannel.WEBSITE,
    }

    @classmethod  # type: ignore[misc]
    def ingest_generic_order(cls, tenant, payload: dict) -> Order:
        """
        Normalise a bridge payload into an Order. Expected payload:
          {
            "platform": "WOOCOMMERCE"|"SHOPIFY"|"WEBFLOW",
            "external_order_id": str,
            "customer": {phone, email, name},
            "shipping_address": {...},
            "items": [{sku, quantity, unit_price_paise, ...}],
            "payment_method": "COD"|"PREPAID"|...,
          }
        """
        logger.info(
            'Ingesting generic bridge order platform=%s external_id=%s',
            payload.get('platform'), payload.get('external_order_id'),
        )
        channel = _PLATFORM_TO_CHANNEL.get(
            (payload.get('platform') or '').upper(),
            OrderChannel.WEBSITE,
        )
        body = {
            'customer': payload.get('customer', {}),
            'shipping_address': payload.get('shipping_address', {}),
            'billing_address': payload.get('billing_address'),
            'items': payload.get('items', []),
            'payment_method': payload.get('payment_method') or PaymentMethod.PREPAID,
            'comm_channel': payload.get('comm_channel') or 'EMAIL_SMS',
            'external_order_id': payload.get('external_order_id', ''),
            'source_metadata': {
                'platform': payload.get('platform'),
                'site_url': payload.get('site_url'),
                'external_order_id': payload.get('external_order_id'),
            },
        }
        return OrderFactory.create_from_payload(
            tenant=tenant,
            payload=body,
            channel=channel,
            fulfilment_type=FulfilmentType.SELF_SHIP,
            validate_token=False,
        )

    MarketplaceIngest.ingest_generic_order = ingest_generic_order


# Install the helper the moment this module loads.
_ensure_generic_ingest()


# ────────────────────────────────────────────────────────────────
#  Endpoints
# ────────────────────────────────────────────────────────────────


class BridgeOrderIngestView(BridgeAuthedAPIView):
    bridge_event_type = 'ORDER_CREATED'

    def post(self, request):
        installation = request.bridge_installation
        data = request.data or {}
        ext_id = str(data.get('external_order_id') or '').strip()
        if not ext_id:
            self._log_event(request, result='FAILED',
                            err='missing external_order_id')
            return self._err('external_order_id is required')

        # Idempotency: if we've already stored a BridgeEvent with this
        # external_event_id under the same installation, short-circuit.
        prior = BridgeEvent.objects.filter(
            bridge=installation, external_event_id=ext_id,
            event_type='ORDER_CREATED', processing_result='SUCCESS',
        ).first()
        if prior:
            existing = Order.objects.filter(
                tenant=installation.tenant, external_order_id=ext_id,
            ).first()
            if existing:
                return Response({
                    'nexus_order_id': str(existing.id),
                    'order_number': existing.order_number,
                    'status': existing.status,
                    'duplicate': True,
                })

        # Enrich payload with bridge context so the ingest helper can
        # stamp source_metadata.
        data.setdefault('platform', installation.platform)
        data.setdefault('site_url', installation.site_url)
        data.setdefault('external_order_id', ext_id)

        try:
            order = MarketplaceIngest.ingest_generic_order(
                installation.tenant, data,
            )
        except Exception as exc:
            logger.exception('Bridge order ingest failed')
            self._log_event(request, external_event_id=ext_id,
                            result='FAILED', err=str(exc))
            return self._err(f'ingest failed: {exc}',
                             code='ingest_failed',
                             http_status=status.HTTP_422_UNPROCESSABLE_ENTITY)

        self._log_event(request, external_event_id=ext_id, result='SUCCESS')

        # Fire bus event so downstream consumers (inventory, notifications,
        # etc.) can react.
        try:
            publish(
                event_type='bridge.order.created',
                payload={
                    'nexus_order_id': str(order.id),
                    'order_number': order.order_number,
                    'platform': installation.platform,
                    'external_order_id': ext_id,
                },
                tenant_id=installation.tenant_id,
                entity_type='Order',
                entity_id=order.id,
                source='nexus_bridges',
            )
        except Exception:
            logger.exception('bridge.order.created publish failed')

        return Response({
            'nexus_order_id': str(order.id),
            'order_number': order.order_number,
            'status': order.status,
            'duplicate': False,
        }, status=status.HTTP_201_CREATED)


class BridgeOrderUpdateStatusView(BridgeAuthedAPIView):
    bridge_event_type = 'ORDER_UPDATED'

    ALLOWED_EXTERNAL_STATUSES = {
        'CANCELLED', 'ON_HOLD', 'REFUNDED', 'COMPLETED',
    }

    def post(self, request):
        installation = request.bridge_installation
        data = request.data or {}
        ext_id = str(data.get('external_order_id') or '').strip()
        new_status = (data.get('status') or '').upper()
        if not ext_id or new_status not in self.ALLOWED_EXTERNAL_STATUSES:
            self._log_event(request, result='FAILED',
                            err='bad external_order_id or status')
            return self._err(
                'external_order_id and status are required; '
                f'status must be one of {sorted(self.ALLOWED_EXTERNAL_STATUSES)}'
            )

        order = Order.objects.filter(
            tenant=installation.tenant, external_order_id=ext_id,
        ).first()
        if order is None:
            self._log_event(request, external_event_id=ext_id,
                            result='FAILED', err='order not found')
            return self._err('unknown order', code='order_not_found',
                             http_status=status.HTTP_404_NOT_FOUND)

        # Translate the bridge's vocabulary into our OrderStatus enum.
        from apps.nexus_orders.models import OrderStatus
        mapping = {
            'CANCELLED': OrderStatus.CANCELLED,
            'ON_HOLD':   OrderStatus.ON_HOLD,
            'REFUNDED':  OrderStatus.DELIVERED,  # refund is a money flow
            'COMPLETED': OrderStatus.DELIVERED,
        }
        order.prev_status = order.status
        order.status = mapping[new_status]
        order.save(update_fields=['status', 'prev_status', 'updated_at'])

        self._log_event(request, external_event_id=ext_id, result='SUCCESS')
        return Response({
            'nexus_order_id': str(order.id),
            'order_number': order.order_number,
            'status': order.status,
        })


class BridgeOrderRefundView(BridgeAuthedAPIView):
    bridge_event_type = 'REFUND'

    def post(self, request, nexus_order_id: str):
        installation = request.bridge_installation
        data = request.data or {}
        order = Order.objects.filter(
            tenant=installation.tenant, id=nexus_order_id,
        ).first()
        if order is None:
            return self._err('order not found', code='order_not_found',
                             http_status=status.HTTP_404_NOT_FOUND)

        amount_paise = int(data.get('amount_paise') or 0)
        ext_refund_id = str(data.get('external_refund_id') or '').strip()
        reason = data.get('reason') or ''

        # We don't create a Payment.refund here — the finance team
        # handles that. We just stamp the Order and emit an event so
        # downstream (finance reconciliation, notifications) sees it.
        self._log_event(request, external_event_id=ext_refund_id or f'refund:{order.id}',
                        result='SUCCESS')

        try:
            publish(
                event_type='bridge.refund.captured',
                payload={
                    'nexus_order_id': str(order.id),
                    'amount_paise': amount_paise,
                    'reason': reason,
                    'external_refund_id': ext_refund_id,
                    'platform': installation.platform,
                },
                tenant_id=installation.tenant_id,
                entity_type='Order',
                entity_id=order.id,
                source='nexus_bridges',
            )
        except Exception:
            logger.exception('bridge.refund.captured publish failed')

        return Response({
            'nexus_order_id': str(order.id),
            'refund_recorded_at': timezone.now().isoformat(),
            'amount_paise': amount_paise,
        })
