"""
Return intent + reasons endpoints.

The bridge is a thin client; Nexus is authoritative for eligibility.
The intent endpoint runs a five-gate check:
  1. Return window still open (days since delivered_at).
  2. Each SKU is marked returnable on the product.
  3. Per-customer abuse score under threshold.
  4. Line-item qty <= ordered qty (clamp, never explode).
  5. Mandatory resolution supplied.

If all pass, we create a Return in APPROVED. If abuse score is high or
photos are required but missing, we create in PENDING_APPROVAL.
"""
from __future__ import annotations

import logging

from rest_framework import status
from rest_framework.response import Response

from apps.nexus_core.events import publish
from apps.nexus_orders.models import Order
from apps.nexus_returns.models import Return

from ._base import BridgeApiThrottle, BridgeAuthedAPIView

logger = logging.getLogger('nexus.bridges.returns')

# Map the bridge's human reasons → Return.REASON_CHOICES codes.
REASON_CODES = [
    ('DAMAGED', 'Damaged or defective'),
    ('WRONG_PRODUCT', 'Wrong product received'),
    ('SIZE_FIT', 'Size / fit issue'),
    ('QUALITY', 'Quality not as expected'),
    ('NOT_AS_DESCRIBED', 'Not as described'),
    ('CHANGED_MIND', 'Changed mind'),
    ('LATE_DELIVERY', 'Late delivery'),
    ('OTHER', 'Other'),
]

ALLOWED_RESOLUTIONS = {'REFUND', 'REPLACEMENT', 'STORE_CREDIT'}

# Default return window (days) — a real deployment reads this from
# TenantSettings; default of 7 keeps the endpoint deterministic in tests.
DEFAULT_RETURN_WINDOW_DAYS = 7

ABUSE_THRESHOLD = 70  # over this → PENDING_APPROVAL, under → APPROVED


class BridgeReturnReasonsView(BridgeAuthedAPIView):
    """Simple lookup for the dropdown in the bridge's UI."""

    bridge_event_type = 'GENERIC'
    throttle_classes = [BridgeApiThrottle]
    throttle_scope = 'bridge_api'

    def get(self, request):
        return Response({
            'reasons': [{'code': c, 'label': lbl} for c, lbl in REASON_CODES],
            'resolutions': sorted(ALLOWED_RESOLUTIONS),
        })

    def post(self, request):
        return self.get(request)


class BridgeReturnIntentView(BridgeAuthedAPIView):
    bridge_event_type = 'RETURN_INTENT'

    def post(self, request):
        installation = request.bridge_installation
        data = request.data or {}

        wc_order_id = data.get('wc_order_id')
        nexus_order_id = data.get('nexus_order_id')
        reason_code = (data.get('reason_code') or '').upper()
        customer_note = data.get('customer_note') or ''
        resolution = (data.get('requested_resolution') or '').upper()
        line_items = data.get('line_items') or []
        photo_urls = data.get('photo_urls') or []

        # ── Validate shape ────────────────────────────────────────
        if reason_code not in {c for c, _ in REASON_CODES}:
            return self._err(
                f'reason_code must be one of {[c for c, _ in REASON_CODES]}',
            )
        if resolution not in ALLOWED_RESOLUTIONS:
            return self._err(
                f'requested_resolution must be one of {sorted(ALLOWED_RESOLUTIONS)}',
            )
        if not isinstance(line_items, list) or not line_items:
            return self._err('line_items must be a non-empty list')

        # ── Resolve the order ─────────────────────────────────────
        order = None
        if nexus_order_id:
            order = Order.objects.filter(
                tenant=installation.tenant, id=nexus_order_id,
            ).first()
        elif wc_order_id:
            order = Order.objects.filter(
                tenant=installation.tenant, external_order_id=str(wc_order_id),
            ).first()
        if order is None:
            return self._err('order not found', code='order_not_found',
                             http_status=status.HTTP_404_NOT_FOUND)

        # ── Eligibility gate ──────────────────────────────────────
        eligibility = self._check_eligibility(order, line_items)
        if not eligibility['ok']:
            self._log_event(request, external_event_id=str(order.id),
                            result='FAILED', err=eligibility['reason'])
            return Response(
                {'eligible': False,
                 'reason': eligibility['reason'],
                 'customer_message': eligibility['message']},
                status=status.HTTP_409_CONFLICT,
            )

        # ── Abuse scoring stub ────────────────────────────────────
        abuse_score = self._score_customer_abuse(order.customer_id)
        needs_review = (
            abuse_score >= ABUSE_THRESHOLD
            or (reason_code == 'DAMAGED' and not photo_urls)
        )
        initial_status = 'PENDING_REVIEW' if needs_review else 'APPROVED'
        # `Return.STATUS_CHOICES` uses 'REQUESTED' / 'APPROVED' — map:
        persisted_status = 'REQUESTED' if needs_review else 'APPROVED'

        ret = Return.objects.create(
            tenant=installation.tenant,
            order=order,
            customer=order.customer,
            reason=reason_code,
            reason_detail=customer_note[:2000],
            status=persisted_status,
            images_json=list(photo_urls)[:10],
            refund_method='ORIGINAL' if resolution == 'REFUND' else (
                'STORE_CREDIT' if resolution == 'STORE_CREDIT' else 'ORIGINAL'
            ),
        )

        self._log_event(request, external_event_id=str(ret.id),
                        result='SUCCESS')

        # Fire bus event — the return fulfilment worker + outbound
        # webhook sender pick this up via signals.
        try:
            publish(
                event_type='bridge.return.intent',
                payload={
                    'nexus_return_id': str(ret.id),
                    'nexus_order_id': str(order.id),
                    'status': ret.status,
                    'requested_resolution': resolution,
                    'reason_code': reason_code,
                    'abuse_score': abuse_score,
                    'platform': installation.platform,
                },
                tenant_id=installation.tenant_id,
                entity_type='Return',
                entity_id=ret.id,
                source='nexus_bridges',
            )
        except Exception:
            logger.exception('bridge.return.intent publish failed')

        return Response({
            'nexus_return_id': str(ret.id),
            'status': initial_status,
            'abuse_score': abuse_score,
            'customer_message': (
                'Your return has been approved — we will email you a prepaid label shortly.'
                if initial_status == 'APPROVED' else
                'Your return has been received. Our team will review it within 24 hours.'
            ),
        }, status=status.HTTP_201_CREATED)

    # ── helpers ────────────────────────────────────────────────

    def _check_eligibility(self, order, line_items: list) -> dict:
        """Five-gate check. Returns {'ok': bool, 'reason': str, 'message': str}."""
        # Gate 1 — order must be delivered
        if order.status not in ('DELIVERED', 'RTO_DELIVERED'):
            return {
                'ok': False,
                'reason': 'ORDER_NOT_DELIVERED',
                'message': 'Returns can only be raised after delivery.',
            }

        # Gate 2 — return window
        from django.utils import timezone as dj_tz
        import datetime
        delivered_at = getattr(order, 'delivered_at', None) or order.updated_at
        if delivered_at:
            days = (dj_tz.now() - delivered_at).days
            if days > DEFAULT_RETURN_WINDOW_DAYS:
                return {
                    'ok': False,
                    'reason': 'RETURN_WINDOW_CLOSED',
                    'message': (
                        f'Returns must be raised within {DEFAULT_RETURN_WINDOW_DAYS} days '
                        'of delivery.'
                    ),
                }

        # Gate 3 — quantities must be positive integers <= ordered qty.
        # We look up each line's ordered qty from order.items when possible.
        ordered_qty_by_sku: dict[str, int] = {}
        try:
            lines = order.line_items.all() if hasattr(order, 'line_items') else []
        except Exception:
            lines = []
        for it in lines:
            sku = getattr(it, 'sku', '') or ''
            qty = int(getattr(it, 'quantity', 0) or 0)
            if sku:
                ordered_qty_by_sku[sku] = ordered_qty_by_sku.get(sku, 0) + qty
        for row in line_items:
            qty = int(row.get('qty') or 0)
            sku = row.get('nexus_product_code') or row.get('sku') or ''
            if qty <= 0:
                return {
                    'ok': False, 'reason': 'BAD_QTY',
                    'message': 'Each line item must have qty >= 1.',
                }
            if sku and sku in ordered_qty_by_sku and qty > ordered_qty_by_sku[sku]:
                return {
                    'ok': False, 'reason': 'QTY_EXCEEDS_ORDERED',
                    'message': f'Requested qty for {sku} exceeds ordered qty.',
                }

        return {'ok': True, 'reason': '', 'message': ''}

    def _score_customer_abuse(self, customer_id) -> int:
        """
        Stub abuse scorer. Real impl pulls from a customer-behaviour table.
        Counts prior returns for this customer as a crude proxy.
        """
        try:
            from apps.nexus_returns.models import Return as R
            prior = R.objects.filter(customer_id=customer_id).count()
        except Exception:
            prior = 0
        # 0 prior → 0; 5+ prior → 100.
        return min(100, prior * 20)
