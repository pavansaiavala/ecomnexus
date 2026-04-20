"""
Behavioral tracking ingest + identify + fraud scoring.

Tracking is strictly fire-and-forget — a failed write must NEVER bubble
up to the customer-facing request. The fraud scorer is called inline
from checkout, but still wraps its work in log_decision() so every
output is auditable.
"""
from __future__ import annotations

import logging

from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response

from apps.nexus_bridges.models import AbandonedCart, TrackingEvent
from apps.nexus_core.ai_decisions.service import log_decision

from ._base import BridgeAuthedAPIView

logger = logging.getLogger('nexus.bridges.tracking')


CART_EVENT_NAMES = {
    'cart_viewed', 'checkout_started', 'product_added_to_cart',
}


class BridgeTrackingCollectView(BridgeAuthedAPIView):
    """
    POST /api/v1/bridges/tracking/collect/
    Always returns 200 — trackers should never block the page.
    """

    bridge_event_type = 'TRACKING'

    def post(self, request):
        installation = request.bridge_installation
        data = request.data or {}
        event_name = (data.get('event_name') or '').strip()
        visitor_id = (data.get('visitor_id') or '').strip()
        if not event_name or not visitor_id:
            # Swallow silently — a malformed tracker hit should not 4xx.
            return Response({'ok': False}, status=status.HTTP_200_OK)

        try:
            TrackingEvent.objects.create(
                tenant=installation.tenant,
                bridge=installation,
                visitor_id=visitor_id[:64],
                session_id=(data.get('session_id') or '')[:64],
                event_name=event_name[:64],
                url=(data.get('url') or '')[:1000],
                referrer=(data.get('referrer') or '')[:1000],
                product_id=(data.get('product_id') or '')[:128],
                payload=data.get('data') or {},
            )
        except Exception:
            logger.exception('TrackingEvent insert failed')

        # If this looks like a cart event, stamp AbandonedCart.
        if event_name in CART_EVENT_NAMES:
            try:
                AbandonedCart.objects.update_or_create(
                    tenant=installation.tenant,
                    bridge=installation,
                    visitor_id=visitor_id[:64],
                    recovered_at=None,
                    defaults={
                        'customer_email': (data.get('customer_email') or '')[:254],
                        'items_json': (data.get('data') or {}).get('items') or [],
                        'subtotal_paise': int(
                            (data.get('data') or {}).get('subtotal_paise') or 0,
                        ),
                        'last_activity_at': timezone.now(),
                    },
                )
            except Exception:
                logger.exception('AbandonedCart upsert failed')

        return Response({'ok': True}, status=status.HTTP_200_OK)


class BridgeTrackingIdentifyView(BridgeAuthedAPIView):
    """Link a visitor_id to a customer_email."""

    bridge_event_type = 'TRACKING_IDENTIFY'

    def post(self, request):
        installation = request.bridge_installation
        data = request.data or {}
        visitor_id = (data.get('visitor_id') or '').strip()
        email = (data.get('customer_email') or '').strip().lower()
        if not (visitor_id and email):
            return Response({'ok': False,
                             'detail': 'visitor_id and customer_email required'},
                            status=status.HTTP_400_BAD_REQUEST)

        # Update every open abandoned cart for this visitor.
        try:
            AbandonedCart.objects.filter(
                tenant=installation.tenant,
                bridge=installation,
                visitor_id=visitor_id,
                recovered_at__isnull=True,
            ).update(customer_email=email)
        except Exception:
            logger.exception('Failed to attach email to AbandonedCart rows')

        return Response({'ok': True})


# ────────────────────────────────────────────────────────────────
#  Fraud scoring
# ────────────────────────────────────────────────────────────────


class BridgeFraudScoreView(BridgeAuthedAPIView):
    """
    GET /api/v1/bridges/fraud/score/?visitor_id=...&cart_value_paise=...
    """

    bridge_event_type = 'FRAUD_SIGNAL'
    HIGH_VALUE_THRESHOLD_PAISE = 10_000 * 100  # ₹10,000

    def get(self, request):
        installation = request.bridge_installation
        visitor_id = request.query_params.get('visitor_id', '').strip()
        try:
            cart_value = int(request.query_params.get('cart_value_paise') or 0)
        except ValueError:
            cart_value = 0
        cod_selected = (
            request.query_params.get('cod_selected', 'false').lower()
            in ('1', 'true', 'yes')
        )

        score = 0
        flags: list[str] = []

        # Rule 1 — new visitor (no prior identified carts) → +20
        try:
            prior_carts = AbandonedCart.objects.filter(
                tenant=installation.tenant,
                bridge=installation,
                visitor_id=visitor_id,
            ).exists() if visitor_id else False
        except Exception:
            prior_carts = False
        if not prior_carts:
            score += 20
            flags.append('NEW_CUSTOMER')

        # Rule 2 — COD → +15
        if cod_selected:
            score += 15
            flags.append('COD')

        # Rule 3 — high value cart → +10
        if cart_value > self.HIGH_VALUE_THRESHOLD_PAISE:
            score += 10
            flags.append('HIGH_VALUE')

        # Rule 4 — distance mismatch: not computable at this layer
        # (requires pincode geocoding) — placeholder +0.
        flags.append('DISTANCE_UNKNOWN')

        score = min(100, score)

        if score >= 70:
            band = 'HIGH'
        elif score >= 35:
            band = 'MEDIUM'
        else:
            band = 'LOW'

        block_cod = band == 'HIGH' and cod_selected

        # Log every scoring call for auditability.
        with log_decision(
            tenant=installation.tenant,
            feature='fraud.bridge_score',
            model='rule-v1',
            input_payload={
                'visitor_id': visitor_id,
                'cart_value_paise': cart_value,
                'cod_selected': cod_selected,
            },
        ) as rec:
            rec.set_output(
                output={
                    'score': score,
                    'risk_band': band,
                    'block_cod': block_cod,
                    'reason_flags': flags,
                },
                confidence=0.6,
            )

        return Response({
            'score': score,
            'risk_band': band,
            'block_cod': block_cod,
            'reason_flags': flags,
        })

    def post(self, request):
        return self.get(request)
