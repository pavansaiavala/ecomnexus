"""
HSN classifier admin endpoints (Phase 2.4).

Routes (mounted under /api/finance/hsn/)
----------------------------------------
  GET  review-queue/                      — paginated list of pending
                                            AI suggestions awaiting review
  POST review/<product_id>/accept/        — accept/override an AI suggestion
                                            (body: {"hsn_code": "<digits>"})
  POST classify/                          — synchronous one-shot classify
                                            (body: {"product_id": "<uuid>"})
"""
from __future__ import annotations

import logging

from django.db.models import Q
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.nexus_core.permissions import IsFinanceOrAbove

logger = logging.getLogger(__name__)


def _latest_ai_log(tenant, sku: str):
    """Return (confidence, reasoning, decision_log_id) for the newest
    non-overridden AI decision for this SKU, or (None, '', None)."""
    from apps.nexus_core.models import AIDecisionLog

    row = (
        AIDecisionLog.objects
        .filter(tenant=tenant, feature='hsn_classify',
                input__sku=sku, human_override=False)
        .order_by('-called_at')
        .values('id', 'confidence', 'output')
        .first()
    )
    if not row:
        return None, '', None
    try:
        conf = float(row['confidence']) if row['confidence'] is not None else None
    except (TypeError, ValueError):
        conf = None
    reasoning = ''
    out = row.get('output') or {}
    if isinstance(out, dict):
        reasoning = str(out.get('reasoning') or '')[:500]
    return conf, reasoning, row['id']


class HSNReviewQueueView(APIView):
    """
    GET /api/finance/hsn/review-queue/?page=1&page_size=50

    Lists products that have an AI suggestion but no manual HSN yet.
    Returns items ordered by most-recently-classified first.
    """
    permission_classes = [IsFinanceOrAbove]

    DEFAULT_PAGE_SIZE = 50
    MAX_PAGE_SIZE = 200

    def get(self, request):
        from apps.nexus_products.models import Product

        tenant = request.nexus_tenant
        try:
            page = max(1, int(request.query_params.get('page', 1)))
        except (TypeError, ValueError):
            page = 1
        try:
            page_size = int(request.query_params.get('page_size', self.DEFAULT_PAGE_SIZE))
        except (TypeError, ValueError):
            page_size = self.DEFAULT_PAGE_SIZE
        page_size = max(1, min(self.MAX_PAGE_SIZE, page_size))

        qs = Product.objects.filter(
            tenant=tenant,
            is_deleted=False,
        ).filter(
            Q(hsn_code='') | Q(hsn_code__isnull=True),
        ).exclude(suggested_hsn_code='').order_by('-hsn_classified_at', '-updated_at')

        total = qs.count()
        offset = (page - 1) * page_size
        products = list(qs[offset:offset + page_size])

        results = []
        for product in products:
            conf, reasoning, _log_id = _latest_ai_log(tenant, product.sku)
            results.append({
                'id':                 str(product.id),
                'sku':                product.sku,
                'name':               product.name,
                'category':           getattr(product.category, 'name', '') if product.category else '',
                'suggested_hsn_code': product.suggested_hsn_code,
                'current_hsn_code':   product.hsn_code or '',
                'confidence':         conf,
                'reasoning':          reasoning,
                'classified_at':      product.hsn_classified_at,
            })

        return Response({
            'count':       total,
            'page':        page,
            'page_size':   page_size,
            'num_pages':   (total + page_size - 1) // page_size if page_size else 0,
            'results':     results,
        })


class HSNAcceptView(APIView):
    """
    POST /api/finance/hsn/review/<product_id>/accept/
    Body: {"hsn_code": "61091000"}  (optional — defaults to suggested_hsn_code)

    Promotes the AI suggestion (or a reviewer-supplied override) onto the
    product and records a human-override row against the latest AI
    decision log for audit.
    """
    permission_classes = [IsFinanceOrAbove]

    def post(self, request, product_id):
        from django.utils import timezone

        from apps.nexus_core.ai_decisions.service import record_override
        from apps.nexus_products.models import Product

        tenant = request.nexus_tenant

        try:
            product = Product.objects.get(id=product_id, tenant=tenant, is_deleted=False)
        except Product.DoesNotExist:
            return Response(
                {'error': {'code': 'NOT_FOUND', 'message': 'Product not found'}},
                status=status.HTTP_404_NOT_FOUND,
            )

        override_hsn = str(request.data.get('hsn_code') or '').strip()
        chosen_hsn = override_hsn or product.suggested_hsn_code

        if not chosen_hsn:
            return Response(
                {'error': {
                    'code': 'NO_HSN',
                    'message': 'No hsn_code supplied and no AI suggestion on record.',
                }},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Cheap sanity check — HSN codes are 4-8 digits, optionally dotted.
        import re
        if not re.match(r'^\d{4,8}(?:\.\d{1,4})?$', chosen_hsn):
            return Response(
                {'error': {
                    'code': 'INVALID_HSN',
                    'message': 'HSN must be 4-8 digits, optionally with a decimal section.',
                }},
                status=status.HTTP_400_BAD_REQUEST,
            )

        previous_suggestion = product.suggested_hsn_code
        product.hsn_code = chosen_hsn
        product.hsn_classified_at = timezone.now()
        product.save(update_fields=['hsn_code', 'hsn_classified_at', 'updated_at'])

        # Mark the underlying AI decision as human-reviewed so the row is
        # counted toward our override rate in the AIDecisionLog dashboards.
        _conf, _reason, log_id = _latest_ai_log(tenant, product.sku)
        if log_id:
            try:
                record_override(
                    decision_log_id=log_id,
                    human_value={
                        'hsn_code':             chosen_hsn,
                        'previous_suggestion':  previous_suggestion,
                    },
                    reason=(
                        'accepted_suggestion'
                        if chosen_hsn == previous_suggestion
                        else 'manual_override'
                    ),
                )
            except Exception:
                logger.exception('Failed to record_override for AIDecisionLog %s', log_id)

        return Response({
            'id':       str(product.id),
            'sku':      product.sku,
            'hsn_code': product.hsn_code,
            'previous_suggestion': previous_suggestion,
            'classified_at': product.hsn_classified_at,
        })


class HSNClassifyNowView(APIView):
    """
    POST /api/finance/hsn/classify/
    Body: {"product_id": "<uuid>"}

    Synchronously classifies a single product and returns the HSNResult
    shape. Does NOT mutate the product — callers can follow up with
    `accept/` if they want to persist.
    """
    permission_classes = [IsFinanceOrAbove]

    def post(self, request):
        from apps.nexus_finance.services.hsn_service import classify_sku
        from apps.nexus_products.models import Product

        tenant = request.nexus_tenant
        product_id = request.data.get('product_id')
        if not product_id:
            return Response(
                {'error': {'code': 'MISSING_PRODUCT_ID', 'message': 'product_id is required'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            product = Product.objects.get(id=product_id, tenant=tenant, is_deleted=False)
        except Product.DoesNotExist:
            return Response(
                {'error': {'code': 'NOT_FOUND', 'message': 'Product not found'}},
                status=status.HTTP_404_NOT_FOUND,
            )

        result = classify_sku(product, tenant=tenant)

        return Response({
            'product_id':            str(product.id),
            'sku':                   product.sku,
            'hsn':                   result.hsn,
            'confidence':            result.confidence,
            'source':                result.source,
            'reasoning':             result.reasoning,
            'suggested_gst_rate':    result.suggested_gst_rate,
            'alternatives':          result.alternatives,
            'requires_human_review': result.requires_human_review,
        })
