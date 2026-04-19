"""
nexus_promotions/views.py
ViewSets and views for the coupon/promotion system.
"""

import logging

from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.permissions import IsNexusAuthenticated, IsOpsManagerOrAbove

from .models import Coupon, CouponRedemption
from .serializers import (
    CouponListSerializer,
    CouponRedemptionSerializer,
    CouponSerializer,
    CouponValidateSerializer,
)
from .services.promotion_engine import Cart, CartItem, PromotionEngine

logger = logging.getLogger(__name__)


class CouponViewSet(viewsets.ModelViewSet):
    """
    CRUD for coupons.
    - list/retrieve: any authenticated user
    - create/update/delete: OpsManager or above
    """

    filterset_fields = ['coupon_type', 'is_active']
    search_fields = ['code', 'name']
    ordering_fields = ['created_at', 'valid_until', 'times_used', 'priority']

    def get_serializer_class(self):
        if self.action == 'list':
            return CouponListSerializer
        return CouponSerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve', 'validate_coupon'):
            return [IsNexusAuthenticated()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return Coupon.objects.filter(
            tenant=self.request.nexus_tenant,
            is_deleted=False,
        )

    def perform_create(self, serializer):
        serializer.save(
            tenant=self.request.nexus_tenant,
            created_by=self.request.user,
        )

    def perform_update(self, serializer):
        serializer.save(updated_at=None)  # auto_now handles it

    @action(detail=False, methods=['get'], url_path='validate')
    def validate_coupon(self, request):
        """
        GET /api/promotions/coupons/validate/?code=SUMMER20&cart_subtotal_paise=50000
        Validates a coupon code against the provided cart details.
        """
        serializer = CouponValidateSerializer(data=request.query_params)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        # Build a minimal Cart from query params
        items = [
            CartItem(
                product_id=str(pid),
                variant_id=None,
                quantity=1,
                unit_price_paise=data['cart_subtotal_paise'],
                category_ids=[str(cid) for cid in data.get('category_ids', [])],
            )
            for pid in data.get('product_ids', [])
        ]
        if not items:
            # No specific products — create a generic cart item
            items = [CartItem(
                product_id='',
                variant_id=None,
                quantity=1,
                unit_price_paise=data['cart_subtotal_paise'],
            )]

        cart = Cart(
            items=items,
            subtotal_paise=data['cart_subtotal_paise'],
            shipping_paise=data.get('shipping_paise', 0),
            channel=data.get('channel', ''),
            customer_tier=data.get('customer_tier', ''),
        )

        engine = PromotionEngine(request.nexus_tenant)
        customer = getattr(request.user, 'customer_profile', None)
        result = engine.validate_and_apply(data['code'], cart, customer)

        return Response({
            'valid': result.valid,
            'coupon_code': result.coupon_code,
            'discount_paise': result.discount_paise,
            'shipping_discount_paise': result.shipping_discount_paise,
            'reason': result.reason,
        })


class CouponRedemptionViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Read-only list/retrieve for coupon redemptions.
    Accessible only by OpsManager or above.
    """

    serializer_class = CouponRedemptionSerializer
    permission_classes = [IsOpsManagerOrAbove]
    filterset_fields = ['coupon', 'customer']
    ordering_fields = ['redeemed_at']

    def get_queryset(self):
        return CouponRedemption.objects.filter(
            tenant=self.request.nexus_tenant,
        ).select_related('coupon', 'customer', 'order')
