"""
Dukaan Platform Integration Views for Nexus Bridge.

Provides:
- Webhook receiver for Dukaan order events
- API endpoints for manual sync operations
- Connection management
"""
import json
import logging
from datetime import datetime

from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.nexus_core.models import Tenant, TenantSettings
from apps.nexus_core.permissions import IsNexusAuthenticated

from .models import DukaanConnection, DukaanOrderMapping, DukaanWebhookLog
from .services.dukaan_sync import backfill_orders, ping, sync_order

logger = logging.getLogger(__name__)


class DukaanWebhookView(APIView):
    """
    Receive Dukaan webhooks for order events.

    POST /api/dukaan/webhooks/

    Headers:
    - X-Nexus-Tenant: Tenant identifier
    - X-Dukaan-Signature: HMAC-SHA256 signature (if configured)
    - X-Dukaan-Delivery-Id: Delivery ID for idempotency

    Events:
    - order.created: New order
    - order.updated: Order status change
    - order.cancelled: Order cancelled
    - order.delivered: Order delivered
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        # Get tenant from header
        tenant_header = request.headers.get('X-Nexus-Tenant')
        if not tenant_header:
            return Response(
                {'error': 'X-Nexus-Tenant header required'},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            tenant = Tenant.objects.get(schema_name=tenant_header)
        except Tenant.DoesNotExist:
            return Response(
                {'error': 'Invalid tenant'},
                status=status.HTTP_404_NOT_FOUND
            )

        # Get signature from header (optional verification)
        signature = request.headers.get('X-Dukaan-Signature', '')

        # Get raw body
        try:
            raw_body = request.body
            dukaan_payload = json.loads(raw_body)
        except json.JSONDecodeError:
            return Response(
                {'error': 'Invalid JSON'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Extract event type and delivery ID
        event_type = dukaan_payload.get('event_type', '')
        delivery_id = request.headers.get('X-Dukaan-Delivery-Id', '')

        # Check for duplicate (idempotency)
        if delivery_id:
            existing = DukaanWebhookLog.objects.filter(
                tenant=tenant,
                dukaan_delivery_id=delivery_id,
            ).first()
            if existing:
                return Response({'status': 'duplicate'}, status=status.HTTP_200_OK)

        # Log webhook receipt
        webhook_log = DukaanWebhookLog.objects.create(
            tenant=tenant,
            event_type=event_type,
            dukaan_delivery_id=delivery_id,
            payload=dukaan_payload,
            status='received',
        )

        # Process webhook based on event type
        from .ingest.dukaan import DukaanIngest

        result = None
        try:
            if event_type in ['order.created', 'order.placed']:
                result = DukaanIngest.ingest_order(
                    tenant=tenant,
                    dukaan_payload=dukaan_payload,
                    raw_body=raw_body,
                    signature=signature,
                )
            elif event_type in ['order.updated', 'order.status_changed']:
                result = DukaanIngest.ingest_order_update(
                    tenant=tenant,
                    dukaan_payload=dukaan_payload,
                    raw_body=raw_body,
                    signature=signature,
                )
            elif event_type in ['order.cancelled', 'order.canceled']:
                result = DukaanIngest.ingest_order_update(
                    tenant=tenant,
                    dukaan_payload=dukaan_payload,
                    raw_body=raw_body,
                    signature=signature,
                )
            elif event_type == 'order.delivered':
                result = DukaanIngest.ingest_order_update(
                    tenant=tenant,
                    dukaan_payload=dukaan_payload,
                    raw_body=raw_body,
                    signature=signature,
                )
            else:
                # Unhandled event type
                webhook_log.status = 'processed'
                webhook_log.processed_at = timezone.now()
                webhook_log.save()
                return Response({'status': 'accepted', 'event': event_type})

            # Update webhook log based on result
            if result and result.get('success'):
                webhook_log.status = 'processed'
                webhook_log.processed_at = timezone.now()
                webhook_log.save()
                return Response(result, status=status.HTTP_201_CREATED)
            else:
                webhook_log.status = 'failed'
                webhook_log.processed_at = timezone.now()
                webhook_log.error_message = result.get('error', 'Unknown error') if result else 'No result'
                webhook_log.save()
                return Response(result or {'error': 'Processing failed'}, status=status.HTTP_400_BAD_REQUEST)

        except Exception as exc:
            logger.exception('Dukaan webhook processing failed: %s', exc)
            webhook_log.status = 'failed'
            webhook_log.processed_at = timezone.now()
            webhook_log.error_message = str(exc)
            webhook_log.save()
            return Response({'error': str(exc)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class DukaanSyncView(APIView):
    """
    Manual sync operations for Dukaan.

    POST /api/dukaan/sync/orders/
    POST /api/dukaan/sync/order/
    """
    permission_classes = [IsNexusAuthenticated]

    def post(self, request, action='orders'):
        tenant = request.nexus_tenant

        if action == 'orders':
            # Backfill orders
            days = request.data.get('days', 30)
            result = backfill_orders(tenant, days=days)
            return Response(result)

        elif action == 'order':
            # Sync specific order
            dukaan_order_id = request.data.get('dukaan_order_id')
            if not dukaan_order_id:
                return Response(
                    {'error': 'dukaan_order_id required'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            result = sync_order(tenant, dukaan_order_id)
            return Response(result)

        return Response(
            {'error': 'Invalid action'},
            status=status.HTTP_400_BAD_REQUEST
        )


class DukaanHealthView(APIView):
    """
    Check Dukaan connection health.

    GET /api/dukaan/health/
    """
    permission_classes = [IsNexusAuthenticated]

    def get(self, request):
        tenant = request.nexus_tenant
        reachable, response_ms, error = ping(tenant)

        # Get connection status
        connection = DukaanConnection.objects.filter(
            tenant=tenant,
            is_active=True,
        ).first()

        return Response({
            'reachable': reachable,
            'response_ms': response_ms,
            'error': error,
            'connected': connection is not None,
            'store_url': connection.store_url if connection else None,
        })


class DukaanConnectionView(APIView):
    """
    Manage Dukaan connection.

    GET /api/dukaan/connection/ - Get connection status
    POST /api/dukaan/connection/ - Connect Dukaan store
    DELETE /api/dukaan/connection/ - Disconnect Dukaan
    """
    permission_classes = [IsNexusAuthenticated]

    def get(self, request):
        tenant = request.nexus_tenant
        connection = DukaanConnection.objects.filter(
            tenant=tenant,
            is_active=True,
        ).first()

        if not connection:
            return Response({
                'connected': False,
                'message': 'No active Dukaan connection',
            })

        return Response({
            'connected': True,
            'store_id': connection.store_id,
            'store_url': connection.store_url,
            'created_at': connection.created_at,
            'last_synced_at': connection.updated_at,
        })

    def post(self, request):
        """Connect Dukaan store using API Key."""
        tenant = request.nexus_tenant

        api_key = request.data.get('api_key')
        store_id = request.data.get('store_id', '')
        store_url = request.data.get('store_url', '')

        if not api_key:
            return Response(
                {'error': 'api_key required'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Store API key in TenantSettings
        TenantSettings.set(tenant, 'dukaan_api_key', api_key, 'STRING')

        # Create or update connection
        connection, created = DukaanConnection.objects.update_or_create(
            tenant=tenant,
            defaults={
                'store_id': store_id,
                'store_url': store_url,
                'api_key': api_key,
                'is_active': True,
                'disconnected_at': None,
            }
        )

        # Test connection
        reachable, response_ms, error = ping(tenant)

        if reachable:
            # Register webhooks (async task)
            from .tasks import register_dukaan_webhooks
            register_dukaan_webhooks.delay(str(tenant.id))

            # Start backfill (async)
            from .tasks import backfill_dukaan_orders
            backfill_dukaan_orders.delay(str(tenant.id), days=30)

            return Response({
                'connected': True,
                'store_id': connection.store_id,
                'store_url': connection.store_url,
                'response_ms': response_ms,
            })
        else:
            return Response({
                'connected': False,
                'error': error,
            }, status=status.HTTP_400_BAD_REQUEST)

    def delete(self, request):
        tenant = request.nexus_tenant
        connection = DukaanConnection.objects.filter(
            tenant=tenant,
            is_active=True,
        ).first()

        if connection:
            connection.is_active = False
            connection.disconnected_at = timezone.now()
            connection.save()

            # Clear credentials from TenantSettings
            TenantSettings.set(tenant, 'dukaan_api_key', '', 'STRING')

            return Response({'status': 'disconnected'})

        return Response(
            {'error': 'No active connection'},
            status=status.HTTP_404_NOT_FOUND
        )


class DukaanInventorySyncView(APIView):
    """
    Sync inventory to Dukaan.

    POST /api/dukaan/sync/inventory/

    Payload:
    {
        "updates": [
            {"product_id": "...", "variant_id": "...", "qty": 100},
            ...
        ]
    }
    """
    permission_classes = [IsNexusAuthenticated]

    def post(self, request):
        tenant = request.nexus_tenant
        updates = request.data.get('updates', [])

        if not updates:
            return Response(
                {'error': 'updates required'},
                status=status.HTTP_400_BAD_REQUEST
            )

        from .services.dukaan_sync import push_inventory_bulk

        result = push_inventory_bulk(tenant, updates)
        return Response(result)
