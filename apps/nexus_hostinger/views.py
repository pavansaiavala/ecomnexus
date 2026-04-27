"""
Hostinger Platform Integration Views for Nexus Bridge.

Provides:
- Webhook receiver for Hostinger order events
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

from .models import HostingerConnection, HostingerOrderMapping, HostingerWebhookLog
from .services.hostinger_client import HostingerApiError, normalize_hostinger_order
from .services.hostinger_sync import backfill_orders, ping, push_inventory_bulk, sync_order

logger = logging.getLogger(__name__)


class HostingerWebhookView(APIView):
    """
    Receive Hostinger webhooks for order events.

    POST /api/hostinger/webhooks/

    Headers:
    - X-Nexus-Tenant: Tenant identifier
    - X-Hostinger-Signature: HMAC-SHA256 signature (optional)
    - X-Hostinger-Delivery-Id: Delivery ID for idempotency

    Events:
    - order.created: New order
    - order.updated: Order status change
    - order.cancelled: Order cancelled
    - order.completed: Order completed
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

        # Get signature from header (optional)
        signature = request.headers.get('X-Hostinger-Signature', '')

        # Get raw body
        try:
            raw_body = request.body
            hostinger_payload = json.loads(raw_body)
        except json.JSONDecodeError:
            return Response(
                {'error': 'Invalid JSON'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Extract event type and delivery ID
        event_type = hostinger_payload.get('event', '')
        delivery_id = request.headers.get('X-Hostinger-Delivery-Id', '')

        # Check for duplicate (idempotency)
        if delivery_id:
            existing = HostingerWebhookLog.objects.filter(
                tenant=tenant,
                hostinger_delivery_id=delivery_id,
            ).first()
            if existing:
                return Response({'status': 'duplicate'}, status=status.HTTP_200_OK)

        # Log webhook receipt
        webhook_log = HostingerWebhookLog.objects.create(
            tenant=tenant,
            event_type=event_type,
            hostinger_delivery_id=delivery_id,
            payload=hostinger_payload,
            status='received',
        )

        # Process webhook based on event type
        result = None
        try:
            if event_type in ['order.created', 'order.updated', 'order.completed', 'order.cancelled']:
                # Extract order data from payload
                order_data = hostinger_payload.get('data', {}).get('order', {})

                if not order_data:
                    webhook_log.status = 'failed'
                    webhook_log.processed_at = timezone.now()
                    webhook_log.error_message = 'No order data in payload'
                    webhook_log.save()
                    return Response(
                        {'error': 'No order data in payload'},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                # Normalize the order
                normalized_order = normalize_hostinger_order(order_data, tenant)

                # Check if order already exists (idempotency via order ID)
                hostinger_order_id = order_data.get('id', '')
                existing_mapping = HostingerOrderMapping.objects.filter(
                    tenant=tenant,
                    hostinger_order_id=hostinger_order_id,
                ).first()

                if existing_mapping:
                    # Update existing order if status changed
                    if event_type == 'order.cancelled':
                        existing_mapping.nexus_order.order_status = 'CANCELLED'
                        existing_mapping.nexus_order.save(update_fields=['order_status', 'updated_at'])
                    elif event_type == 'order.completed':
                        existing_mapping.nexus_order.order_status = 'DELIVERED'
                        existing_mapping.nexus_order.save(update_fields=['order_status', 'updated_at'])

                    webhook_log.status = 'processed'
                    webhook_log.processed_at = timezone.now()
                    webhook_log.save()

                    return Response({
                        'status': 'updated',
                        'order_id': str(existing_mapping.nexus_order.id),
                    }, status=status.HTTP_200_OK)

                # Create new order
                from apps.nexus_orders.services.order_factory import OrderFactory

                factory = OrderFactory(tenant=tenant)
                nexus_order = factory.create_from_external(normalized_order)

                # Create mapping
                HostingerOrderMapping.objects.create(
                    tenant=tenant,
                    hostinger_order_id=hostinger_order_id,
                    hostinger_order_number=order_data.get('number', ''),
                    nexus_order=nexus_order,
                    hostinger_status=order_data.get('status', ''),
                    last_synced_at=timezone.now(),
                )

                webhook_log.status = 'processed'
                webhook_log.processed_at = timezone.now()
                webhook_log.save()

                return Response({
                    'status': 'created',
                    'order_id': str(nexus_order.id),
                }, status=status.HTTP_201_CREATED)

            else:
                # Unhandled event type
                webhook_log.status = 'processed'
                webhook_log.processed_at = timezone.now()
                webhook_log.save()
                return Response({'status': 'accepted', 'event': event_type})

        except Exception as exc:
            logger.exception('Hostinger webhook processing failed: %s', exc)
            webhook_log.status = 'failed'
            webhook_log.processed_at = timezone.now()
            webhook_log.error_message = str(exc)
            webhook_log.save()
            return Response({'error': str(exc)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class HostingerSyncView(APIView):
    """
    Manual sync operations for Hostinger.

    POST /api/hostinger/sync/orders/
    POST /api/hostinger/sync/order/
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
            hostinger_order_id = request.data.get('hostinger_order_id')
            if not hostinger_order_id:
                return Response(
                    {'error': 'hostinger_order_id required'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            result = sync_order(tenant, hostinger_order_id)
            return Response(result)

        return Response(
            {'error': 'Invalid action'},
            status=status.HTTP_400_BAD_REQUEST
        )


class HostingerHealthView(APIView):
    """
    Check Hostinger connection health.

    GET /api/hostinger/health/
    """
    permission_classes = [IsNexusAuthenticated]

    def get(self, request):
        tenant = request.nexus_tenant
        reachable, response_ms, error = ping(tenant)

        # Get connection status
        connection = HostingerConnection.objects.filter(
            tenant=tenant,
            is_active=True,
        ).first()

        return Response({
            'reachable': reachable,
            'response_ms': response_ms,
            'error': error,
            'connected': connection is not None,
            'site_url': connection.site_url if connection else None,
        })


class HostingerConnectionView(APIView):
    """
    Manage Hostinger connection.

    POST /api/hostinger/connect/ - Connect with API key
    GET /api/hostinger/connection/ - Get connection status
    DELETE /api/hostinger/connection/ - Disconnect Hostinger
    """
    permission_classes = [IsNexusAuthenticated]

    def post(self, request):
        """Connect Hostinger with API key."""
        tenant = request.nexus_tenant

        api_key = request.data.get('api_key')
        site_id = request.data.get('site_id')
        site_url = request.data.get('site_url', '')

        if not api_key or not site_id:
            return Response(
                {'error': 'api_key and site_id required'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Store credentials in TenantSettings
        TenantSettings.set(tenant, 'hostinger_api_key', api_key, 'STRING')
        TenantSettings.set(tenant, 'hostinger_site_id', site_id, 'STRING')

        # Test connection
        from .services.hostinger_client import HostingerClient, HostingerApiError

        client = HostingerClient(tenant, api_key=api_key)
        try:
            # Test by listing orders
            client.list_orders(limit=1)

            # Create connection record
            HostingerConnection.objects.update_or_create(
                tenant=tenant,
                site_id=site_id,
                defaults={
                    'site_url': site_url,
                    'api_key': api_key,
                    'is_active': True,
                    'disconnected_at': None,
                }
            )

            return Response({
                'connected': True,
                'site_id': site_id,
                'site_url': site_url,
            })

        except HostingerApiError as exc:
            return Response({
                'connected': False,
                'error': str(exc),
            }, status=status.HTTP_400_BAD_REQUEST)

    def get(self, request):
        """Get connection status."""
        tenant = request.nexus_tenant
        connection = HostingerConnection.objects.filter(
            tenant=tenant,
            is_active=True,
        ).first()

        if not connection:
            return Response({
                'connected': False,
                'message': 'No active Hostinger connection',
            })

        return Response({
            'connected': True,
            'site_id': connection.site_id,
            'site_url': connection.site_url,
            'created_at': connection.created_at,
            'last_synced_at': connection.updated_at,
        })

    def delete(self, request):
        """Disconnect Hostinger."""
        tenant = request.nexus_tenant
        connection = HostingerConnection.objects.filter(
            tenant=tenant,
            is_active=True,
        ).first()

        if connection:
            connection.is_active = False
            connection.disconnected_at = timezone.now()
            connection.save()

            # Clear credentials from TenantSettings
            TenantSettings.set(tenant, 'hostinger_api_key', '', 'STRING')
            TenantSettings.set(tenant, 'hostinger_site_id', '', 'STRING')

            return Response({'status': 'disconnected'})

        return Response(
            {'error': 'No active connection'},
            status=status.HTTP_404_NOT_FOUND
        )


class HostingerInventorySyncView(APIView):
    """
    Sync inventory to Hostinger.

    POST /api/hostinger/sync/inventory/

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

        result = push_inventory_bulk(tenant, updates)
        return Response(result)


class HostingerOrdersView(APIView):
    """
    List orders from Hostinger.

    GET /api/hostinger/orders/?limit=100&offset=0&status=pending
    """
    permission_classes = [IsNexusAuthenticated]

    def get(self, request):
        tenant = request.nexus_tenant

        limit = int(request.query_params.get('limit', 100))
        offset = int(request.query_params.get('offset', 0))
        status_filter = request.query_params.get('status', None)

        from .services.hostinger_sync import pull_orders

        result = pull_orders(tenant, limit=limit, offset=offset, status=status_filter)
        return Response(result)
