import logging

from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.permissions import IsFinanceOrAbove, IsNexusAuthenticated, IsOpsManagerOrAbove

from .models import ChannelHealth, ChannelSkuMapping, MarketplaceOrder, MarketplacePnL, MarketplaceSyncLog, PlatformFee
from .serializers import (
    ChannelHealthSerializer,
    ChannelSkuMappingSerializer,
    MarketplaceOrderListSerializer,
    MarketplaceOrderSerializer,
    MarketplacePnLSerializer,
    MarketplaceSyncLogSerializer,
    PlatformFeeSerializer,
)

logger = logging.getLogger(__name__)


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
    ordering = ['-last_checked_at']

    def get_queryset(self):
        return ChannelHealth.objects.filter(tenant=self.request.nexus_tenant)


class MarketplaceSyncViewSet(viewsets.GenericViewSet):
    """
    Endpoints for triggering and monitoring product sync with marketplaces.
    All writes require IsOpsManagerOrAbove; log reads require IsNexusAuthenticated.
    """
    permission_classes = [IsOpsManagerOrAbove]
    serializer_class = MarketplaceSyncLogSerializer

    def get_queryset(self):
        return MarketplaceSyncLog.objects.filter(tenant=self.request.nexus_tenant)

    @action(detail=False, methods=['post'], url_path='sync/(?P<platform>[^/.]+)')
    def sync_platform(self, request, platform=None):
        """
        POST /api/marketplace/sync/{platform}/
        Trigger a product sync for the specified platform.
        Body: { "direction": "PUSH" | "PULL" | "BOTH" }  (default: "BOTH")
        Returns: { "log_id": "<uuid>", "status": "RUNNING" }
        """
        from .tasks import sync_platform_products

        direction = request.data.get('direction', 'BOTH').upper()
        valid_directions = {'PUSH', 'PULL', 'BOTH'}
        if direction not in valid_directions:
            return Response(
                {'error': f'Invalid direction. Must be one of {sorted(valid_directions)}.'},
                status=400,
            )

        tenant = request.nexus_tenant
        triggered_by_id = str(request.user.pk) if request.user and request.user.pk else None

        # Create the log immediately so the caller has an ID to poll
        sync_log = MarketplaceSyncLog.objects.create(
            tenant=tenant,
            platform=platform.upper(),
            direction=direction,
            status='RUNNING',
            triggered_by=request.user if request.user.is_authenticated else None,
        )

        try:
            sync_platform_products.delay(
                str(tenant.id),
                platform.upper(),
                direction,
                triggered_by_id,
            )
        except Exception as exc:
            logger.error('sync_platform failed to enqueue task for %s: %s', platform, exc)
            MarketplaceSyncLog.objects.filter(pk=sync_log.pk).update(status='FAILED')
            return Response({'error': 'Failed to enqueue sync task.'}, status=500)

        return Response({'log_id': str(sync_log.id), 'status': 'RUNNING'}, status=202)

    @action(detail=False, methods=['post'], url_path='sync-all')
    def sync_all(self, request):
        """
        POST /api/marketplace/sync-all/
        Dispatch sync tasks for all configured platforms for this tenant.
        Returns: { "dispatched": ["SHOPIFY", "AMAZON_IN", ...] }
        """
        from .tasks import sync_all_platform_products

        tenant = request.nexus_tenant
        try:
            sync_all_platform_products.delay(str(tenant.id))
        except Exception as exc:
            logger.error('sync_all failed to enqueue for tenant %s: %s', tenant.id, exc)
            return Response({'error': 'Failed to enqueue sync tasks.'}, status=500)

        return Response({'queued': True, 'tenant_id': str(tenant.id)}, status=202)

    @action(detail=False, methods=['get'], url_path='sync-logs', permission_classes=[IsNexusAuthenticated])
    def sync_logs(self, request):
        """
        GET /api/marketplace/sync-logs/?platform=SHOPIFY
        List sync logs for this tenant, optionally filtered by platform.
        """
        qs = self.get_queryset()
        platform = request.query_params.get('platform')
        if platform:
            qs = qs.filter(platform=platform.upper())
        page = self.paginate_queryset(qs)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)
        serializer = self.get_serializer(qs, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['get'], url_path='sync-status', lookup_field='pk', permission_classes=[IsNexusAuthenticated])
    def sync_status(self, request, pk=None):
        """
        GET /api/marketplace/sync/{id}/sync-status/
        Poll the status of a single sync log entry.
        """
        try:
            log = self.get_queryset().get(pk=pk)
        except MarketplaceSyncLog.DoesNotExist:
            return Response({'error': 'Sync log not found.'}, status=404)
        serializer = self.get_serializer(log)
        return Response(serializer.data)
