"""
DRF API views for channel integration management.
"""
from __future__ import annotations

import logging

from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.nexus_channels.adapters.registry import get_adapter
from apps.nexus_channels.models import (
    ChannelConnection,
    ChannelPricingRule,
    ChannelPushLog,
    ChannelSKUMapping,
    ChannelWebhookLog,
    SyncJob,
)
from apps.nexus_channels.serializers import (
    ChannelConnectionListSerializer,
    ChannelConnectionSerializer,
    ChannelHealthSerializer,
    ChannelPricingRuleSerializer,
    ChannelPushLogSerializer,
    ChannelSKUMappingSerializer,
    ChannelWebhookLogSerializer,
    SyncJobCreateSerializer,
    SyncJobSerializer,
    WebhookReplaySerializer,
)
from apps.nexus_channels.webhooks.router import WebhookReceiverView

logger = logging.getLogger(__name__)


class TenantScopedMixin:
    """Filter queryset to current tenant."""

    def get_queryset(self):
        return self.queryset.filter(tenant=self.request.tenant)


class ChannelConnectionViewSet(TenantScopedMixin, viewsets.ModelViewSet):
    """CRUD for channel connections."""

    queryset = ChannelConnection.objects.all()
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        if self.action == 'list':
            return ChannelConnectionListSerializer
        return ChannelConnectionSerializer

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.tenant)

    def perform_update(self, serializer):
        serializer.save(tenant=self.request.tenant)

    @action(detail=True, methods=['post'])
    def health_check(self, request, pk=None):
        """Run health check for a connection."""
        conn = self.get_object()
        adapter_class = get_adapter(conn.channel_code)
        if not adapter_class:
            return Response({'error': 'Unknown adapter'}, status=status.HTTP_400_BAD_REQUEST)

        adapter = adapter_class(conn)
        result = adapter.health_check()

        conn.health_status = {
            'healthy': result.healthy,
            'latency_ms': result.latency_ms,
            'error': result.error,
            'checked_at': result.checked_at.isoformat() if result.checked_at else None,
        }
        conn.save(update_fields=['health_status', 'updated_at'])

        serializer = ChannelHealthSerializer({
            'channel_code': conn.channel_code,
            'connection_id': conn.id,
            'healthy': result.healthy,
            'latency_ms': result.latency_ms,
            'error': result.error,
            'checked_at': result.checked_at,
        })
        return Response(serializer.data)

    @action(detail=True, methods=['post'])
    def register_webhooks(self, request, pk=None):
        """Register webhooks for a connection."""
        conn = self.get_object()
        callback_url = request.data.get('callback_url', conn.webhook_endpoint_url)
        if not callback_url:
            return Response({'error': 'callback_url required'}, status=status.HTTP_400_BAD_REQUEST)

        adapter_class = get_adapter(conn.channel_code)
        adapter = adapter_class(conn)
        regs = adapter.register_webhooks(callback_url)
        return Response({'registered': len(regs), 'webhooks': [{'event': r.event_type, 'url': r.url} for r in regs]})

    @action(detail=True, methods=['post'])
    def sync_inventory(self, request, pk=None):
        """Trigger inventory sync for all mapped SKUs on this connection."""
        conn = self.get_object()
        from apps.nexus_channels.tasks import sync_inventory_to_channel
        skus = list(conn.sku_mappings.filter(is_active=True).values_list('channel_sku', flat=True))
        for sku in skus:
            sync_inventory_to_channel.delay(sku, conn.channel_code, str(conn.tenant_id))
        return Response({'queued': len(skus)})


class ChannelSKUMappingViewSet(TenantScopedMixin, viewsets.ModelViewSet):
    """CRUD for SKU mappings."""

    queryset = ChannelSKUMapping.objects.all()
    serializer_class = ChannelSKUMappingSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return super().get_queryset().select_related('connection')

    @action(detail=False, methods=['post'])
    def bulk_import(self, request):
        """Bulk import SKU mappings from CSV/JSON."""
        mappings = request.data.get('mappings', [])
        created = 0
        for m in mappings:
            _, was_created = ChannelSKUMapping.objects.get_or_create(
                tenant=self.request.tenant,
                connection_id=m['connection_id'],
                channel_sku=m['channel_sku'],
                defaults={
                    'nexus_variant_id': m['nexus_variant_id'],
                    'channel_variant_id': m.get('channel_variant_id', ''),
                    'channel_listing_id': m.get('channel_listing_id', ''),
                    'is_active': True,
                },
            )
            if was_created:
                created += 1
        return Response({'created': created, 'total': len(mappings)})


class SyncJobViewSet(TenantScopedMixin, viewsets.ReadOnlyModelViewSet):
    """Monitor sync jobs."""

    queryset = SyncJob.objects.all().order_by('-created_at')
    serializer_class = SyncJobSerializer
    permission_classes = [IsAuthenticated]

    @action(detail=False, methods=['post'])
    def trigger(self, request):
        """Trigger a new sync job."""
        serializer = SyncJobCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        data = serializer.validated_data
        job = SyncJob.objects.create(
            tenant=request.tenant,
            sync_type=data['sync_type'],
            channel_code=data.get('channel_code', ''),
            entity_ids=data.get('entity_ids', []),
            config=data.get('config', {}),
            status='PENDING',
        )

        # Queue appropriate task
        from apps.nexus_channels import tasks
        if data['sync_type'] == 'PRODUCT':
            tasks.sync_products_bulk.delay(str(job.id))
        elif data['sync_type'] == 'INVENTORY':
            tasks.sync_inventory_bulk.delay(str(job.id))
        elif data['sync_type'] == 'ORDER':
            tasks.backfill_orders_job.delay(str(job.id))

        return Response(SyncJobSerializer(job).data, status=status.HTTP_202_ACCEPTED)


class ChannelWebhookLogViewSet(TenantScopedMixin, viewsets.ReadOnlyModelViewSet):
    """View webhook logs with replay capability."""

    queryset = ChannelWebhookLog.objects.all().order_by('-received_at')
    serializer_class = ChannelWebhookLogSerializer
    permission_classes = [IsAuthenticated]

    @action(detail=True, methods=['post'])
    def replay(self, request, pk=None):
        """Re-process a webhook."""
        log = self.get_object()
        from apps.nexus_channels.tasks import process_channel_webhook
        process_channel_webhook.delay(str(log.id))
        return Response({'status': 'queued', 'webhook_log_id': str(log.id)})


class ChannelPushLogViewSet(TenantScopedMixin, viewsets.ReadOnlyModelViewSet):
    """View push logs with retry capability."""

    queryset = ChannelPushLog.objects.all().order_by('-pushed_at')
    serializer_class = ChannelPushLogSerializer
    permission_classes = [IsAuthenticated]

    @action(detail=True, methods=['post'])
    def retry(self, request, pk=None):
        """Retry a failed push."""
        log = self.get_object()
        # Re-queue based on push type
        from apps.nexus_channels import tasks
        if log.push_type == 'INVENTORY':
            # Need SKU from request payload
            sku = log.request_payload.get('sku', '')
            tasks.sync_inventory_to_channel.delay(sku, log.connection.channel_code, str(log.connection.tenant_id))
        elif log.push_type == 'PRODUCT':
            tasks.sync_product_to_channel.delay(log.entity_id, log.connection.channel_code, str(log.connection.tenant_id))
        elif log.push_type == 'FULFILLMENT':
            tasks.push_fulfillment_to_channel.delay(str(log.entity_id), log.connection.channel_code, str(log.connection.tenant_id))
        return Response({'status': 'queued', 'push_log_id': str(log.id)})


class ChannelHealthView(APIView):
    """Aggregate health status across all connections."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        connections = ChannelConnection.objects.filter(tenant=request.tenant)
        results = []
        for conn in connections:
            hs = conn.health_status or {}
            results.append({
                'channel_code': conn.channel_code,
                'connection_id': str(conn.id),
                'connection_name': conn.connection_name,
                'status': conn.status,
                'healthy': hs.get('healthy', False),
                'last_check': hs.get('checked_at'),
                'latency_ms': hs.get('latency_ms'),
                'error': hs.get('error'),
            })
        return Response({'channels': results, 'total': len(results), 'healthy': sum(1 for r in results if r['healthy'])})


class ChannelPricingRuleViewSet(TenantScopedMixin, viewsets.ModelViewSet):
    """CRUD for pricing rules."""

    queryset = ChannelPricingRule.objects.all()
    serializer_class = ChannelPricingRuleSerializer
    permission_classes = [IsAuthenticated]
