"""
App Connections API views for the unified channel integration experience.

Provides endpoints for:
- Channel catalog (metadata)
- Connection CRUD with validation
- Sync status and control
- Webhook registration
"""
from __future__ import annotations

import logging
from typing import Any, Dict, List

from django.db import transaction
from django.utils import timezone
from rest_framework import status, serializers
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.viewsets import ModelViewSet

from apps.nexus_channels.adapters.registry import get_adapter
from apps.nexus_channels.catalog import (
    CHANNEL_CATALOG,
    get_channel_metadata,
    list_channels,
    to_dict,
)
from apps.nexus_channels.models import (
    ChannelConnection,
    ChannelPushLog,
    ChannelWebhookLog,
    SyncJob,
)
from apps.nexus_channels.serializers import (
    ChannelConnectionListSerializer,
    ChannelConnectionSerializer,
    SyncJobSerializer,
)
from apps.nexus_channels.services.credentials import decrypt_credentials
from apps.nexus_core.permissions import IsNexusAuthenticated, IsITAdminOrAbove
from apps.nexus_core.api_key_auth import (
    HasIntegrationReadScope,
    HasIntegrationWriteScope,
    HasIntegrationSyncScope,
    HasWebhookReadScope,
    HasWebhookWriteScope,
)

logger = logging.getLogger(__name__)


# ─────────────────────────────────────────────────────────────────────────────
# Serializers
# ─────────────────────────────────────────────────────────────────────────────

class ChannelCatalogSerializer(serializers.Serializer):
    """Serializer for channel catalog response."""
    code = serializers.CharField()
    name = serializers.CharField()
    description = serializers.CharField()
    auth_type = serializers.CharField()
    icon = serializers.CharField()
    capabilities = serializers.DictField()
    credential_fields = serializers.ListField()
    is_bridge_connection = serializers.BooleanField()
    bridge_url = serializers.CharField(allow_blank=True)
    default_sync_interval_minutes = serializers.IntegerField()
    supports_realtime = serializers.BooleanField()
    oauth = serializers.DictField(allow_null=True)


class ConnectionCreateSerializer(serializers.Serializer):
    """Serializer for creating a new connection with validation."""
    channel_code = serializers.CharField(required=True)
    connection_name = serializers.CharField(default='default')
    credentials_plain = serializers.DictField(required=True)
    config = serializers.DictField(default=dict)
    webhook_endpoint_url = serializers.CharField(allow_blank=True, default='')
    auto_sync = serializers.BooleanField(default=True)


class ConnectionValidateSerializer(serializers.Serializer):
    """Serializer for connection validation request."""
    channel_code = serializers.CharField(required=True)
    credentials_plain = serializers.DictField(required=True)


class SyncStatusSerializer(serializers.Serializer):
    """Serializer for sync status response."""
    connection_id = serializers.UUIDField()
    channel_code = serializers.CharField()
    status = serializers.CharField()
    last_sync_at = serializers.DateTimeField(allow_null=True)
    last_webhook_at = serializers.DateTimeField(allow_null=True)
    health_status = serializers.DictField()
    recent_jobs = serializers.ListField()
    webhook_health = serializers.DictField()
    entity_counts = serializers.DictField()


class InitialSyncRequestSerializer(serializers.Serializer):
    """Serializer for initial sync request."""
    sync_orders = serializers.BooleanField(default=True)
    sync_products = serializers.BooleanField(default=True)
    sync_inventory = serializers.BooleanField(default=True)
    sync_customers = serializers.BooleanField(default=False)
    date_from = serializers.DateTimeField(allow_null=True, default=None)
    date_to = serializers.DateTimeField(allow_null=True, default=None)


# ─────────────────────────────────────────────────────────────────────────────
# Permission Classes
# ─────────────────────────────────────────────────────────────────────────────

class ChannelPermissionMixin:
    """Mixin for channel viewset permissions with API key scope enforcement."""

    def get_permissions(self):
        """Return appropriate permissions based on action."""
        if self.action in ['list', 'retrieve']:
            return [IsNexusAuthenticated(), HasIntegrationReadScope()]
        elif self.action == 'sync_status':
            return [IsNexusAuthenticated(), HasIntegrationReadScope(), HasWebhookReadScope()]
        elif self.action in ['create', 'update', 'partial_update']:
            return [IsNexusAuthenticated(), IsITAdminOrAbove(), HasIntegrationWriteScope()]
        elif self.action in ['destroy', 'disconnect']:
            return [IsNexusAuthenticated(), IsITAdminOrAbove(), HasIntegrationWriteScope()]
        elif self.action == 'initial_sync':
            return [IsNexusAuthenticated(), IsITAdminOrAbove(), HasIntegrationSyncScope()]
        elif self.action == 'register_webhooks':
            return [IsNexusAuthenticated(), IsITAdminOrAbove(), HasWebhookWriteScope()]
        elif self.action == 'reconnect':
            return [IsNexusAuthenticated(), IsITAdminOrAbove(), HasIntegrationWriteScope()]
        elif self.action == 'validate_credentials':
            return [IsNexusAuthenticated(), IsITAdminOrAbove(), HasIntegrationWriteScope()]
        return [IsNexusAuthenticated()]


# ─────────────────────────────────────────────────────────────────────────────
# ViewSets
# ─────────────────────────────────────────────────────────────────────────────

class AppConnectionsViewSet(ChannelPermissionMixin, ModelViewSet):
    """
    Unified App Connections API.

    Provides endpoints for managing channel connections including:
    - CRUD operations
    - Health checks
    - Initial sync
    - Sync status
    - Webhook registration
    - Disconnect
    """

    queryset = ChannelConnection.objects.all()
    serializer_class = ChannelConnectionSerializer

    def get_queryset(self):
        """Filter to current tenant."""
        tenant = getattr(self.request, 'nexus_tenant', None)
        if tenant is None:
            return self.queryset.none()
        return self.queryset.filter(tenant=tenant)

    def get_serializer_class(self):
        if self.action == 'list':
            return ChannelConnectionListSerializer
        return ChannelConnectionSerializer

    def perform_create(self, serializer):
        """Create with tenant and audit logging."""
        tenant = self.request.nexus_tenant
        connection = serializer.save(tenant=tenant)

        # Log audit event
        self._log_audit(
            action='CONNECTION_CREATED',
            connection=connection,
            details={'channel_code': connection.channel_code}
        )

        return connection

    def perform_update(self, serializer):
        """Update with audit logging."""
        connection = serializer.save()

        self._log_audit(
            action='CONNECTION_UPDATED',
            connection=connection,
            details={'channel_code': connection.channel_code}
        )

        return connection

    def perform_destroy(self, instance):
        """Disconnect with cleanup and audit logging."""
        self._log_audit(
            action='CONNECTION_DISCONNECTED',
            connection=instance,
            details={
                'channel_code': instance.channel_code,
                'connection_name': instance.connection_name
            }
        )

        # Optionally revoke webhooks before deleting
        if instance.webhook_endpoint_url:
            try:
                adapter_class = get_adapter(instance.channel_code)
                if adapter_class and hasattr(adapter_class, 'unregister_webhooks'):
                    adapter = adapter_class(instance)
                    adapter.unregister_webhooks()
            except Exception as e:
                logger.warning(f"Failed to unregister webhooks: {e}")

        instance.delete()

    def _log_audit(self, action: str, connection: ChannelConnection, details: Dict):
        """Log audit event for connection operations."""
        from apps.nexus_core.models import AuditLog
        AuditLog.objects.create(
            tenant=connection.tenant,
            action=action,
            entity_type='ChannelConnection',
            entity_id=str(connection.id),
            user=getattr(self.request, 'user', None),
            details=details,
        )

    @action(detail=True, methods=['post'])
    def validate_credentials(self, request, pk=None):
        """
        Validate credentials without saving.

        POST /api/channels/connections/{id}/validate_credentials/
        """
        connection = self.get_object()
        serializer = ConnectionValidateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        channel_code = serializer.validated_data['channel_code']
        credentials = serializer.validated_data['credentials_plain']

        # Get adapter
        adapter_class = get_adapter(channel_code)
        if not adapter_class:
            return Response(
                {'error': f'Unknown channel: {channel_code}'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Create temporary connection for validation
        temp_connection = ChannelConnection(
            channel_code=channel_code,
            credentials={'_temp': credentials},  # Will be encrypted on save
        )

        try:
            adapter = adapter_class(temp_connection)
            health = adapter.health_check()

            if health.healthy:
                return Response({
                    'valid': True,
                    'latency_ms': health.latency_ms,
                    'message': 'Credentials validated successfully'
                })
            else:
                return Response({
                    'valid': False,
                    'error': health.error or 'Health check failed',
                    'latency_ms': health.latency_ms,
                }, status=status.HTTP_400_BAD_REQUEST)

        except Exception as e:
            logger.exception("Credential validation failed")
            return Response({
                'valid': False,
                'error': str(e),
            }, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=['post'])
    def initial_sync(self, request, pk=None):
        """
        Trigger initial data sync for a connection.

        POST /api/channels/connections/{id}/initial_sync/
        """
        connection = self.get_object()
        serializer = InitialSyncRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        data = serializer.validated_data
        jobs_created = []

        # Get channel metadata
        metadata = get_channel_metadata(connection.channel_code)
        caps = metadata.capabilities if metadata else {}

        with transaction.atomic():
            # Sync orders
            if data['sync_orders'] and caps.get('orders', True):
                job = self._create_sync_job(
                    connection=connection,
                    sync_type='ORDER',
                    config={'date_from': data.get('date_from'), 'date_to': data.get('date_to')}
                )
                jobs_created.append(job)

            # Sync products
            if data['sync_products'] and caps.get('products', True):
                job = self._create_sync_job(
                    connection=connection,
                    sync_type='PRODUCT',
                    config={}
                )
                jobs_created.append(job)

            # Sync inventory
            if data['sync_inventory'] and caps.get('inventory', True):
                job = self._create_sync_job(
                    connection=connection,
                    sync_type='INVENTORY',
                    config={}
                )
                jobs_created.append(job)

        # Queue the jobs
        from apps.nexus_channels import tasks
        for job in jobs_created:
            if job.sync_type == 'ORDER':
                tasks.backfill_orders_job.delay(str(job.id))
            elif job.sync_type == 'PRODUCT':
                tasks.sync_products_bulk.delay(str(job.id))
            elif job.sync_type == 'INVENTORY':
                tasks.sync_inventory_bulk.delay(str(job.id))

        # Log audit
        self._log_audit(
            action='INITIAL_SYNC_TRIGGERED',
            connection=connection,
            details={
                'jobs_created': [str(j.id) for j in jobs_created],
                'job_types': [j.sync_type for j in jobs_created],
            }
        )

        return Response({
            'jobs_queued': len(jobs_created),
            'jobs': [{
                'id': str(j.id),
                'sync_type': j.sync_type,
                'status': j.status,
            } for j in jobs_created],
        }, status=status.HTTP_202_ACCEPTED)

    def _create_sync_job(self, connection: ChannelConnection, sync_type: str, config: Dict) -> SyncJob:
        """Create a sync job for a connection."""
        return SyncJob.objects.create(
            tenant=connection.tenant,
            sync_type=sync_type,
            channel_code=connection.channel_code,
            config={'connection_id': str(connection.id), **config},
            status='PENDING',
        )

    @action(detail=True, methods=['get'])
    def sync_status(self, request, pk=None):
        """
        Get comprehensive sync status for a connection.

        GET /api/channels/connections/{id}/sync_status/
        """
        connection = self.get_object()

        # Recent sync jobs
        recent_jobs = SyncJob.objects.filter(
            tenant=connection.tenant,
            channel_code=connection.channel_code,
        ).order_by('-created_at')[:10]

        # Recent webhook logs
        recent_webhooks = ChannelWebhookLog.objects.filter(
            connection=connection,
        ).order_by('-received_at')[:10]

        # Recent push logs
        recent_pushes = ChannelPushLog.objects.filter(
            connection=connection,
        ).order_by('-pushed_at')[:10]

        # Calculate webhook health
        webhook_success_rate = self._calculate_webhook_health(recent_webhooks)
        push_success_rate = self._calculate_push_health(recent_pushes)

        # Entity counts (placeholder - would query actual entities)
        entity_counts = self._get_entity_counts(connection)

        return Response({
            'connection_id': str(connection.id),
            'channel_code': connection.channel_code,
            'connection_name': connection.connection_name,
            'status': connection.status,
            'last_sync_at': connection.last_sync_at,
            'last_webhook_at': connection.last_webhook_at,
            'health_status': connection.health_status or {},
            'recent_jobs': [{
                'id': str(j.id),
                'sync_type': j.sync_type,
                'status': j.status,
                'progress_pct': j.progress_pct,
                'created_at': j.created_at.isoformat(),
                'started_at': j.started_at.isoformat() if j.started_at else None,
                'completed_at': j.completed_at.isoformat() if j.completed_at else None,
            } for j in recent_jobs],
            'webhook_health': {
                'success_rate_24h': webhook_success_rate,
                'recent_webhooks': [{
                    'id': str(w.id),
                    'event_type': w.event_type,
                    'processing_result': w.processing_result,
                    'received_at': w.received_at.isoformat(),
                } for w in recent_webhooks[:5]],
            },
            'push_health': {
                'success_rate_24h': push_success_rate,
                'recent_pushes': [{
                    'id': str(p.id),
                    'push_type': p.push_type,
                    'success': p.success,
                    'pushed_at': p.pushed_at.isoformat(),
                } for p in recent_pushes[:5]],
            },
            'entity_counts': entity_counts,
        })

    def _calculate_webhook_health(self, webhook_logs) -> float:
        """Calculate webhook success rate from recent logs."""
        if not webhook_logs:
            return 100.0
        total = len(webhook_logs)
        successful = sum(1 for w in webhook_logs if w.processing_result == 'SUCCESS')
        return round((successful / total) * 100, 1) if total > 0 else 100.0

    def _calculate_push_health(self, push_logs) -> float:
        """Calculate push success rate from recent logs."""
        if not push_logs:
            return 100.0
        total = len(push_logs)
        successful = sum(1 for p in push_logs if p.success)
        return round((successful / total) * 100, 1) if total > 0 else 100.0

    def _get_entity_counts(self, connection: ChannelConnection) -> Dict[str, int]:
        """Get counts of synced entities for a connection."""
        # This is a placeholder - actual implementation would query mapped entities
        return {
            'orders': 0,  # Would query orders with this channel
            'products': connection.sku_mappings.filter(is_active=True).count(),
            'customers': 0,  # Would query customers
            'pending_syncs': SyncJob.objects.filter(
                tenant=connection.tenant,
                channel_code=connection.channel_code,
                status__in=['PENDING', 'RUNNING'],
            ).count(),
        }

    @action(detail=True, methods=['post'])
    def register_webhooks(self, request, pk=None):
        """
        Register webhooks for a connection.

        POST /api/channels/connections/{id}/register_webhooks/
        """
        connection = self.get_object()
        callback_url = request.data.get('callback_url', connection.webhook_endpoint_url)

        if not callback_url:
            return Response(
                {'error': 'callback_url required'},
                status=status.HTTP_400_BAD_REQUEST
            )

        adapter_class = get_adapter(connection.channel_code)
        if not adapter_class:
            return Response(
                {'error': 'Unknown adapter'},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            adapter = adapter_class(connection)
            regs = adapter.register_webhooks(callback_url)

            # Update connection with webhook URL
            connection.webhook_endpoint_url = callback_url
            connection.save(update_fields=['webhook_endpoint_url', 'updated_at'])

            # Log audit
            self._log_audit(
                action='WEBHOOKS_REGISTERED',
                connection=connection,
                details={'callback_url': callback_url, 'webhooks': len(regs)}
            )

            return Response({
                'registered': len(regs),
                'webhooks': [{'event': r.event_type, 'url': r.url} for r in regs]
            })

        except Exception as e:
            logger.exception("Webhook registration failed")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @action(detail=True, methods=['post'])
    def disconnect(self, request, pk=None):
        """
        Disconnect a channel (soft delete with cleanup).

        POST /api/channels/connections/{id}/disconnect/
        """
        connection = self.get_object()

        # Update status
        connection.status = 'PAUSED'
        connection.save(update_fields=['status', 'updated_at'])

        # Log audit
        self._log_audit(
            action='CONNECTION_PAUSED',
            connection=connection,
            details={'previous_status': 'ACTIVE'}
        )

        return Response({
            'status': 'disconnected',
            'connection_id': str(connection.id),
            'message': f'{connection.channel_code} connection has been paused.'
        })

    @action(detail=True, methods=['post'])
    def reconnect(self, request, pk=None):
        """
        Reconnect a paused channel.

        POST /api/channels/connections/{id}/reconnect/
        """
        connection = self.get_object()

        connection.status = 'ACTIVE'
        connection.save(update_fields=['status', 'updated_at'])

        # Log audit
        self._log_audit(
            action='CONNECTION_RECONNECTED',
            connection=connection,
            details={'previous_status': 'PAUSED'}
        )

        return Response({
            'status': 'active',
            'connection_id': str(connection.id),
            'message': f'{connection.channel_code} connection has been reactivated.'
        })


# ─────────────────────────────────────────────────────────────────────────────
# Standalone Views
# ─────────────────────────────────────────────────────────────────────────────

class ChannelCatalogView(APIView):
    """
    Get channel catalog metadata.

    GET /api/channels/catalog/
    """
    permission_classes = [IsNexusAuthenticated, HasIntegrationReadScope]

    def get(self, request):
        """Return channel catalog."""
        channels = list_channels()
        return Response({
            'channels': [to_dict(c) for c in channels],
            'total': len(channels),
        })


class ChannelCatalogDetailView(APIView):
    """
    Get metadata for a specific channel.

    GET /api/channels/catalog/{channel_code}/
    """
    permission_classes = [IsNexusAuthenticated, HasIntegrationReadScope]

    def get(self, request, channel_code):
        """Return specific channel metadata."""
        metadata = get_channel_metadata(channel_code)
        if not metadata:
            return Response(
                {'error': f'Unknown channel: {channel_code}'},
                status=status.HTTP_404_NOT_FOUND
            )
        return Response(to_dict(metadata))


class ConnectionValidateView(APIView):
    """
    Validate credentials without creating a connection.

    POST /api/channels/connections/validate/
    """
    permission_classes = [IsNexusAuthenticated, IsITAdminOrAbove, HasIntegrationWriteScope]

    def post(self, request):
        """Validate credentials for a channel."""
        serializer = ConnectionValidateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        channel_code = serializer.validated_data['channel_code']
        credentials = serializer.validated_data['credentials_plain']

        # Get channel metadata
        metadata = get_channel_metadata(channel_code)
        if not metadata:
            return Response(
                {'error': f'Unknown channel: {channel_code}'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Get adapter
        adapter_class = get_adapter(channel_code)
        if not adapter_class:
            return Response({
                'valid': False,
                'error': f'Adapter not implemented for {channel_code}',
            }, status=status.HTTP_400_BAD_REQUEST)

        # Create temporary connection for validation
        from apps.nexus_core.models import Tenant
        tenant = request.nexus_tenant

        temp_connection = ChannelConnection(
            tenant=tenant,
            channel_code=channel_code,
            connection_name='__validation__',
        )
        # Set decrypted credentials directly (won't be saved)
        temp_connection.credentials = {'_temp': credentials}

        try:
            adapter = adapter_class(temp_connection)
            health = adapter.health_check()

            if health.healthy:
                return Response({
                    'valid': True,
                    'latency_ms': health.latency_ms,
                    'channel_code': channel_code,
                    'capabilities': to_dict(metadata)['capabilities'],
                    'message': 'Credentials validated successfully'
                })
            else:
                return Response({
                    'valid': False,
                    'error': health.error or 'Health check failed',
                    'latency_ms': health.latency_ms,
                }, status=status.HTTP_400_BAD_REQUEST)

        except Exception as e:
            logger.exception("Credential validation failed")
            return Response({
                'valid': False,
                'error': str(e),
            }, status=status.HTTP_400_BAD_REQUEST)


class TenantConnectionsSummaryView(APIView):
    """
    Get summary of all connections for the tenant.

    GET /api/channels/connections-summary/
    """
    permission_classes = [IsNexusAuthenticated, HasIntegrationReadScope]

    def get(self, request):
        """Return connection summary."""
        tenant = request.nexus_tenant

        connections = ChannelConnection.objects.filter(tenant=tenant)

        # Group by channel
        by_channel = {}
        for conn in connections:
            code = conn.channel_code
            if code not in by_channel:
                by_channel[code] = {
                    'connected': False,
                    'connections': [],
                    'has_errors': False,
                }
            by_channel[code]['connected'] = True
            by_channel[code]['connections'].append({
                'id': str(conn.id),
                'name': conn.connection_name,
                'status': conn.status,
                'last_sync_at': conn.last_sync_at.isoformat() if conn.last_sync_at else None,
            })
            if conn.status == 'ERROR':
                by_channel[code]['has_errors'] = True

        # Get all channels
        all_channels = list_channels()
        result = []
        for channel in all_channels:
            info = by_channel.get(channel.code, {'connected': False, 'connections': [], 'has_errors': False})
            result.append({
                'channel': to_dict(channel),
                'status': 'connected' if info['connected'] else 'not_connected',
                'connections': info['connections'],
                'has_errors': info['has_errors'],
            })

        return Response({
            'channels': result,
            'total_connected': sum(1 for r in result if r['status'] == 'connected'),
            'total_channels': len(result),
        })
