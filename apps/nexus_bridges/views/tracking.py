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


_DISPOSABLE_EMAIL_DOMAINS = frozenset({
    'mailinator.com', 'guerrillamail.com', 'temp-mail.org', 'throwam.com',
    'yopmail.com', 'trashmail.com', 'fakeinbox.com', 'sharklasers.com',
    'guerrillamailblock.com', 'grr.la', 'spam4.me', 'maildrop.cc',
    'dispostable.com', 'spamgourmet.com', 'trashmail.me',
})


class BridgeFraudScoreView(BridgeAuthedAPIView):
    """
    GET /api/v1/bridges/fraud/score/
    Query params:
      visitor_id, cart_value_paise, cod_selected,
      customer_id, email, billing_pincode, shipping_pincode,
      device_fingerprint (optional — reserved for client-side fingerprinting)
    """

    bridge_event_type = 'FRAUD_SIGNAL'
    HIGH_VALUE_THRESHOLD_PAISE = 10_000 * 100  # ₹10,000
    NIGHT_HOURS = frozenset(range(22, 24)) | frozenset(range(0, 6))  # 22:00–05:59

    def get(self, request):
        installation = request.bridge_installation
        tenant = installation.tenant

        visitor_id = request.query_params.get('visitor_id', '').strip()
        try:
            cart_value = int(request.query_params.get('cart_value_paise') or 0)
        except ValueError:
            cart_value = 0
        cod_selected = (
            request.query_params.get('cod_selected', 'false').lower()
            in ('1', 'true', 'yes')
        )
        customer_id = request.query_params.get('customer_id', '').strip()
        email = request.query_params.get('email', '').strip().lower()
        billing_pincode = request.query_params.get('billing_pincode', '').strip()
        shipping_pincode = request.query_params.get('shipping_pincode', '').strip()
        device_fingerprint = request.query_params.get('device_fingerprint', '').strip()
        ip_address = (
            request.META.get('HTTP_X_FORWARDED_FOR', '').split(',')[0].strip()
            or request.META.get('REMOTE_ADDR', '')
        )

        score = 0
        flags: list[str] = []

        # Signal 1 — new visitor (no prior identified carts) → +20
        try:
            prior_carts = AbandonedCart.objects.filter(
                tenant=tenant, bridge=installation, visitor_id=visitor_id,
            ).exists() if visitor_id else False
        except Exception:
            prior_carts = False
        if not prior_carts:
            score += 20
            flags.append('NEW_CUSTOMER')

        # Signal 2 — COD → +15
        if cod_selected:
            score += 15
            flags.append('COD')

        # Signal 3 — high value cart → +10
        if cart_value > self.HIGH_VALUE_THRESHOLD_PAISE:
            score += 10
            flags.append('HIGH_VALUE')

        # Signal 4 — address mismatch (billing vs shipping pincode differ) → +10
        if billing_pincode and shipping_pincode and billing_pincode != shipping_pincode:
            score += 10
            flags.append('ADDRESS_MISMATCH')

        # Signal 5 — account age < 7 days → +15
        if customer_id:
            try:
                from django.contrib.auth import get_user_model
                User = get_user_model()
                user = User.objects.filter(id=customer_id).only('date_joined').first()
                if user:
                    age_days = (timezone.now() - user.date_joined).days
                    if age_days < 7:
                        score += 15
                        flags.append('NEW_ACCOUNT')
            except Exception:
                pass

        # Signal 6 — order velocity: >2 orders by this customer in last 24h → +10
        if customer_id:
            try:
                from apps.nexus_orders.models import Order
                from django.utils import timezone as tz
                from datetime import timedelta
                cutoff = tz.now() - timedelta(hours=24)
                recent = Order.objects.filter(
                    tenant=tenant,
                    customer_id=customer_id,
                    created_at__gte=cutoff,
                    is_deleted=False,
                ).count()
                if recent > 2:
                    score += 10
                    flags.append('HIGH_ORDER_VELOCITY')
            except Exception:
                pass

        # Signal 7 — night-time ordering (22:00–05:59 IST) with COD → +20
        try:
            from django.utils import timezone as tz
            import zoneinfo
            ist = zoneinfo.ZoneInfo('Asia/Kolkata')
            local_hour = tz.now().astimezone(ist).hour
            if local_hour in self.NIGHT_HOURS and cod_selected:
                score += 20
                flags.append('NIGHT_COD')
        except Exception:
            pass

        # Signal 8 — disposable email domain → +15
        if email and '@' in email:
            domain = email.split('@', 1)[1]
            if domain in _DISPOSABLE_EMAIL_DOMAINS:
                score += 15
                flags.append('DISPOSABLE_EMAIL')

        # Signal 9 — device fingerprint mismatch (client must send hash) → +10
        # Activates only when fingerprint is provided and seen on a different visitor_id
        if device_fingerprint and visitor_id:
            try:
                from django.core.cache import cache
                fp_key = f'fraud:fp:{tenant.id}:{device_fingerprint}'
                known_visitor = cache.get(fp_key)
                if known_visitor and known_visitor != visitor_id:
                    score += 10
                    flags.append('DEVICE_FINGERPRINT_MISMATCH')
                else:
                    cache.set(fp_key, visitor_id, timeout=86400)
            except Exception:
                pass

        # Signal 10 — IP in known bad-actor cache (can be seeded via admin) → +15
        if ip_address:
            try:
                from django.core.cache import cache
                if cache.get(f'fraud:ip:block:{ip_address}'):
                    score += 15
                    flags.append('BLOCKED_IP')
            except Exception:
                pass

        score = min(100, score)

        if score >= 70:
            band = 'HIGH'
        elif score >= 35:
            band = 'MEDIUM'
        else:
            band = 'LOW'

        block_cod = band == 'HIGH' and cod_selected

        with log_decision(
            tenant=tenant,
            feature='fraud.bridge_score',
            model='rule-v2',
            input_payload={
                'visitor_id': visitor_id,
                'cart_value_paise': cart_value,
                'cod_selected': cod_selected,
                'customer_id': customer_id,
                'billing_pincode': billing_pincode,
                'shipping_pincode': shipping_pincode,
            },
        ) as rec:
            rec.set_output(
                output={'score': score, 'risk_band': band, 'block_cod': block_cod, 'reason_flags': flags},
                confidence=0.75,
            )

        return Response({
            'score': score,
            'risk_band': band,
            'block_cod': block_cod,
            'reason_flags': flags,
        })

    def post(self, request):
        return self.get(request)
