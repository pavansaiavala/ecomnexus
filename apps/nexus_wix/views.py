"""
Wix Platform Integration Views for Nexus Bridge.

Provides:
- OAuth callback handler for Wix OAuth flow
- Webhook receiver for Wix order events
- API endpoints for manual sync operations
"""
import json
import logging
from datetime import datetime

from django.shortcuts import redirect
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.nexus_core.models import Tenant, TenantSettings
from apps.nexus_core.permissions import IsNexusAuthenticated

from .models import WixConnection, WixOrderMapping, WixWebhookLog
from .services.wix_client import WixAuthError, exchange_code_for_token
from .services.wix_sync import backfill_orders, ping, sync_order

logger = logging.getLogger(__name__)


class WixOAuthCallbackView(APIView):
    """
    Handle Wix OAuth callback.

    GET /api/wix/oauth/callback/?code=...&state=...

    Steps:
    1. Exchange code for access token
    2. Store credentials in TenantSettings
    3. Create WixConnection record
    4. Register webhooks
    5. Trigger backfill (async)
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        code = request.query_params.get('code')
        state = request.query_params.get('state')
        error = request.query_params.get('error')

        if error:
            logger.error('Wix OAuth error: %s', error)
            return Response(
                {'error': 'oauth_denied', 'detail': error},
                status=status.HTTP_400_BAD_REQUEST
            )

        if not code:
            return Response(
                {'error': 'missing_code'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Get tenant from state or header
        tenant_id = state or request.headers.get('X-Nexus-Tenant')
        if not tenant_id:
            return Response(
                {'error': 'missing_tenant'},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            tenant = Tenant.objects.get(id=tenant_id)
        except Tenant.DoesNotExist:
            return Response(
                {'error': 'invalid_tenant'},
                status=status.HTTP_404_NOT_FOUND
            )

        # Build redirect URI
        redirect_uri = request.build_absolute_uri('/').rstrip('/') + '/api/wix/oauth/callback/'

        try:
            # Exchange code for token
            token_data = exchange_code_for_token(tenant, code, redirect_uri)
        except WixAuthError as exc:
            logger.error('Wix OAuth token exchange failed: %s', exc)
            return Response(
                {'error': 'token_exchange_failed', 'detail': str(exc)},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Create or update WixConnection
        site_id = token_data.get('site_id', '')
        WixConnection.objects.update_or_create(
            tenant=tenant,
            site_id=site_id,
            defaults={
                'site_url': site_id,  # Will be updated when we fetch site info
                'access_token': token_data['access_token'],
                'refresh_token': token_data.get('refresh_token', ''),
                'scopes': token_data.get('scope', '').split(),
                'is_active': True,
                'disconnected_at': None,
            }
        )

        # Register webhooks (async task)
        from .tasks import register_wix_webhooks
        register_wix_webhooks.delay(str(tenant.id))

        # Start backfill (async)
        from .tasks import backfill_wix_orders
        backfill_wix_orders.delay(str(tenant.id), days=30)

        # Redirect to success page
        success_url = TenantSettings.get(
            tenant,
            'wix_oauth_success_url',
            '/admin/integrations/'
        )
        return redirect(success_url)


class WixWebhookView(APIView):
    """
    Receive Wix webhooks for order events.

    POST /api/wix/webhooks/

    Headers:
    - X-Nexus-Tenant: Tenant identifier
    - X-Wix-Signature: HMAC-SHA256 signature
    - X-Wix-Timestamp: Request timestamp

    Events:
    - order.created: New order
    - order.updated: Order status change
    - order.cancelled: Order cancelled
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

        # Get signature from header
        signature = request.headers.get('X-Wix-Signature', '')

        # Get raw body
        try:
            raw_body = request.body
            wix_payload = json.loads(raw_body)
        except json.JSONDecodeError:
            return Response(
                {'error': 'Invalid JSON'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Extract event type and delivery ID
        event_type = wix_payload.get('event', '')
        delivery_id = request.headers.get('X-Wix-Request-Id', '')

        # Check for duplicate (idempotency)
        if delivery_id:
            existing = WixWebhookLog.objects.filter(
                tenant=tenant,
                wix_delivery_id=delivery_id,
            ).first()
            if existing:
                return Response({'status': 'duplicate'}, status=status.HTTP_200_OK)

        # Log webhook receipt
        webhook_log = WixWebhookLog.objects.create(
            tenant=tenant,
            event_type=event_type,
            wix_delivery_id=delivery_id,
            payload=wix_payload,
            status='received',
        )

        # Process webhook based on event type
        from .ingest.wix import WixIngest

        result = None
        try:
            if event_type == 'order.created':
                result = WixIngest.ingest_order(
                    tenant=tenant,
                    wix_payload=wix_payload,
                    raw_body=raw_body,
                    signature=signature,
                )
            elif event_type == 'order.updated':
                result = WixIngest.ingest_order_update(
                    tenant=tenant,
                    wix_payload=wix_payload,
                    raw_body=raw_body,
                    signature=signature,
                )
            elif event_type == 'order.cancelled':
                result = WixIngest.ingest_order_update(
                    tenant=tenant,
                    wix_payload=wix_payload,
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
            logger.exception('Wix webhook processing failed: %s', exc)
            webhook_log.status = 'failed'
            webhook_log.processed_at = timezone.now()
            webhook_log.error_message = str(exc)
            webhook_log.save()
            return Response({'error': str(exc)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class WixSyncView(APIView):
    """
    Manual sync operations for Wix.

    POST /api/wix/sync/orders/
    POST /api/wix/sync/order/{wix_order_id}/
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
            wix_order_id = request.data.get('wix_order_id')
            if not wix_order_id:
                return Response(
                    {'error': 'wix_order_id required'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            result = sync_order(tenant, wix_order_id)
            return Response(result)

        return Response(
            {'error': 'Invalid action'},
            status=status.HTTP_400_BAD_REQUEST
        )


class WixHealthView(APIView):
    """
    Check Wix connection health.

    GET /api/wix/health/
    """
    permission_classes = [IsNexusAuthenticated]

    def get(self, request):
        tenant = request.nexus_tenant
        reachable, response_ms, error = ping(tenant)

        # Get connection status
        connection = WixConnection.objects.filter(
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


class WixConnectionView(APIView):
    """
    Manage Wix connection.

    GET /api/wix/connection/ - Get connection status
    DELETE /api/wix/connection/ - Disconnect Wix
    """
    permission_classes = [IsNexusAuthenticated]

    def get(self, request):
        tenant = request.nexus_tenant
        connection = WixConnection.objects.filter(
            tenant=tenant,
            is_active=True,
        ).first()

        if not connection:
            return Response({
                'connected': False,
                'message': 'No active Wix connection',
            })

        return Response({
            'connected': True,
            'site_id': connection.site_id,
            'site_url': connection.site_url,
            'scopes': connection.scopes,
            'created_at': connection.created_at,
            'last_synced_at': connection.updated_at,
        })

    def delete(self, request):
        tenant = request.nexus_tenant
        connection = WixConnection.objects.filter(
            tenant=tenant,
            is_active=True,
        ).first()

        if connection:
            connection.is_active = False
            connection.disconnected_at = timezone.now()
            connection.save()

            # Clear credentials from TenantSettings
            TenantSettings.set(tenant, 'wix_access_token', '', 'STRING')
            TenantSettings.set(tenant, 'wix_refresh_token', '', 'STRING')

            return Response({'status': 'disconnected'})

        return Response(
            {'error': 'No active connection'},
            status=status.HTTP_404_NOT_FOUND
        )


class WixInventorySyncView(APIView):
    """
    Sync inventory to Wix.

    POST /api/wix/sync/inventory/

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

        from .services.wix_sync import push_inventory_bulk

        result = push_inventory_bulk(tenant, updates)
        return Response(result)
