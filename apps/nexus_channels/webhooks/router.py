"""
Generic webhook router.

Receives webhooks from all channels at:
    POST /api/v1/channels/webhooks/<channel_code>/<connection_id>/

Steps:
  1. Lookup ChannelConnection
  2. Load adapter
  3. Verify signature
  4. Log to ChannelWebhookLog
  5. Queue Celery task for async processing
"""
from __future__ import annotations

import json
import logging

from django.http import HttpResponse, JsonResponse
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.csrf import csrf_exempt

from apps.nexus_channels.models import ChannelConnection, ChannelWebhookLog
from apps.nexus_channels.services.sync_logger import SyncLogger

logger = logging.getLogger(__name__)


@method_decorator(csrf_exempt, name='dispatch')
class WebhookReceiverView(View):
    """Receive webhooks from any channel."""

    def post(self, request, channel_code: str, connection_id: str):
        body = request.body
        headers = dict(request.headers)

        try:
            conn = ChannelConnection.objects.get(
                id=connection_id,
                channel_code=channel_code.upper(),
            )
        except ChannelConnection.DoesNotExist:
            logger.warning("Webhook for unknown connection: %s %s", channel_code, connection_id)
            return HttpResponse("Not found", status=404)

        # Load adapter
        from apps.nexus_channels.adapters.registry import get_adapter
        adapter_class = get_adapter(conn.channel_code)
        if not adapter_class:
            return HttpResponse("Unknown channel", status=400)

        adapter = adapter_class(conn)
        sync_logger = SyncLogger(conn)

        # Parse payload
        try:
            payload = json.loads(body.decode('utf-8'))
        except json.JSONDecodeError:
            payload = {'_raw_body': body.decode('utf-8', errors='replace')}

        # Store headers in payload for verification replay
        payload['_headers'] = {k.lower(): v for k, v in headers.items()}

        # Verify signature
        signature_valid = adapter.verify_webhook(headers, body)

        # Extract event ID for deduplication
        channel_event_id = self._extract_event_id(channel_code, payload)

        # Log webhook
        log = sync_logger.log_webhook(
            event_type=headers.get('X-Shopify-Topic', 'unknown'),
            channel_event_id=channel_event_id,
            payload=payload,
            signature_valid=signature_valid,
        )

        if not signature_valid:
            sync_logger.mark_webhook_processed(log.id, result='FAILED', error='Invalid signature')
            return HttpResponse("Invalid signature", status=401)

        # Queue async processing
        try:
            from apps.nexus_channels.tasks import process_channel_webhook
            process_channel_webhook.delay(str(log.id))
        except Exception as exc:
            logger.error("Failed to queue webhook task: %s", exc)
            # Fallback: process synchronously
            from apps.nexus_channels.services.order_sync import OrderSyncService
            service = OrderSyncService(conn.tenant)
            service.process_webhook(str(log.id))

        return HttpResponse("OK", status=200)

    def get(self, request, channel_code: str, connection_id: str):
        """Handle WhatsApp/Meta webhook verification (hub.challenge)."""
        challenge = request.GET.get('hub.challenge')
        verify_token = request.GET.get('hub.verify_token')

        if not challenge:
            return HttpResponse("Bad request", status=400)

        try:
            conn = ChannelConnection.objects.get(
                id=connection_id,
                channel_code=channel_code.upper(),
            )
        except ChannelConnection.DoesNotExist:
            return HttpResponse("Not found", status=404)

        # Verify token matches stored credential
        from apps.nexus_channels.services.credentials import decrypt_credentials
        creds = decrypt_credentials(conn.credentials)
        if verify_token == creds.get('webhook_verify_token', conn.webhook_secret):
            return HttpResponse(challenge, status=200)
        return HttpResponse("Forbidden", status=403)

    @staticmethod
    def _extract_event_id(channel_code: str, payload: dict) -> str:
        """Extract a unique event ID from the payload for deduplication."""
        code = channel_code.upper()
        if code == 'SHOPIFY':
            # Use X-Shopify-Webhook-Id header if stored
            return str(payload.get('_headers', {}).get('x-shopify-webhook-id', ''))
        if code in ('AMAZON_SELLER', 'AMAZON_FBA'):
            return payload.get('NotificationId', '')
        if code == 'WHATSAPP':
            return payload.get('entry', [{}])[0].get('id', '')
        # Generic fallback
        order = payload.get('order', payload)
        return str(order.get('id', ''))
