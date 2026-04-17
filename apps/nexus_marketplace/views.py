from rest_framework import viewsets

from apps.nexus_core.permissions import IsFinanceOrAbove, IsNexusAuthenticated, IsOpsManagerOrAbove

from .models import ChannelHealth, ChannelSkuMapping, MarketplaceOrder, MarketplacePnL, PlatformFee
from .serializers import (
    ChannelHealthSerializer,
    ChannelSkuMappingSerializer,
    MarketplaceOrderListSerializer,
    MarketplaceOrderSerializer,
    MarketplacePnLSerializer,
    PlatformFeeSerializer,
)


class MarketplaceOrderViewSet(viewsets.ModelViewSet):
    serializer_class = MarketplaceOrderSerializer
    filterset_fields = ['platform', 'status', 'sku']
    search_fields = ['external_order_id', 'sku']
    ordering_fields = ['order_date', 'selling_price_paise']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return MarketplaceOrder.objects.filter(tenant=self.request.nexus_tenant)

    def get_serializer_class(self):
        if self.action == 'list':
            return MarketplaceOrderListSerializer
        return MarketplaceOrderSerializer

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class PlatformFeeViewSet(viewsets.ModelViewSet):
    serializer_class = PlatformFeeSerializer
    filterset_fields = ['platform', 'sku']
    ordering_fields = ['date']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsFinanceOrAbove()]

    def get_queryset(self):
        return PlatformFee.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class MarketplacePnLViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = MarketplacePnLSerializer
    permission_classes = [IsNexusAuthenticated]
    filterset_fields = ['platform', 'sku', 'period']
    ordering_fields = ['period_date', 'true_margin_pct']

    def get_queryset(self):
        return MarketplacePnL.objects.filter(tenant=self.request.nexus_tenant)


class ChannelSkuMappingViewSet(viewsets.ModelViewSet):
    """CRUD for platform SKU mappings."""
    serializer_class = ChannelSkuMappingSerializer
    permission_classes = [IsOpsManagerOrAbove]
    filterset_fields = ['platform', 'product', 'is_active', 'sync_enabled']
    search_fields = ['platform_listing_id', 'platform_sku']

    def get_queryset(self):
        return ChannelSkuMapping.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class ChannelHealthViewSet(viewsets.ReadOnlyModelViewSet):
    """Read channel health status — updated by 5-min cron."""
    serializer_class = ChannelHealthSerializer
    permission_classes = [IsNexusAuthenticated]
    filterset_fields = ['platform', 'status']

    def get_queryset(self):
        return ChannelHealth.objects.filter(tenant=self.request.nexus_tenant)
