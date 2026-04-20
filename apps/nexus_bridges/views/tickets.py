"""
Ticket widget endpoints for the bridge-embedded chat widget.

  - POST /api/v1/bridges/tickets/widget/bootstrap/  — theme + config
  - POST /api/v1/bridges/tickets/                   — create from widget
  - POST /api/v1/bridges/tickets/{id}/reply/        — customer reply
"""
from __future__ import annotations

import logging

from rest_framework import status
from rest_framework.response import Response

from apps.nexus_core.events import publish
from apps.nexus_tickets.models import Ticket

from ._base import BridgeAuthedAPIView

logger = logging.getLogger('nexus.bridges.tickets')


class BridgeTicketWidgetBootstrapView(BridgeAuthedAPIView):
    """Reply with theme + enabled features for the embedded widget."""

    bridge_event_type = 'WIDGET_BOOTSTRAP'

    def post(self, request):
        installation = request.bridge_installation
        tenant = installation.tenant
        data = request.data or {}
        widget_token = (data.get('widget_token') or '').strip()
        # widget_token is treated as informational — HMAC already gated us.

        return Response({
            'tenant_id': str(tenant.id),
            'widget_theme': {
                'primary_color': getattr(tenant, 'brand_primary_color', '') or '#1a73e8',
                'logo_url': getattr(tenant, 'brand_logo_url', '') or '',
                'brand_name': getattr(tenant, 'platform_name_override', '') or tenant.name,
            },
            'position': 'bottom-right',
            'enabled_channels': ['chat', 'email'],
            'unread_count_for_user': 0,
        })


class BridgeTicketCreateView(BridgeAuthedAPIView):
    """Create a ticket on behalf of an end-customer from the widget."""

    bridge_event_type = 'TICKET_CREATE'

    def post(self, request):
        installation = request.bridge_installation
        data = request.data or {}
        email = (data.get('customer_email') or '').strip().lower()
        subject = (data.get('subject') or '').strip()
        message = (data.get('message') or '').strip()
        nexus_order_id = data.get('nexus_order_id') or ''

        if not (email and subject and message):
            return self._err(
                'customer_email, subject and message are required',
            )

        ticket = Ticket.objects.create(
            tenant=installation.tenant,
            type='COMPLAINT',
            priority='MEDIUM',
            status='PENDING_REVIEW',
            reference_id=str(nexus_order_id)[:36],
            ai_reasoning=message[:4000],
        )

        # Attach widget context if the ticket model supports it. We fall
        # back gracefully so a TicketContext row is optional.
        try:
            from apps.nexus_tickets.models import TicketContext
            TicketContext.objects.create(
                tenant=installation.tenant,
                ticket=ticket,
                context_json={
                    'source': 'bridge_widget',
                    'platform': installation.platform,
                    'site_url': installation.site_url,
                    'customer_email': email,
                    'subject': subject,
                    'message': message,
                    'attachments': data.get('attachments') or [],
                },
            )
        except Exception:
            logger.exception('Failed to persist TicketContext for widget ticket')

        self._log_event(request, external_event_id=str(ticket.id),
                        result='SUCCESS')

        try:
            publish(
                event_type='bridge.ticket.created',
                payload={
                    'ticket_id': str(ticket.id),
                    'platform': installation.platform,
                    'customer_email_hash': str(hash(email)),
                },
                tenant_id=installation.tenant_id,
                entity_type='Ticket',
                entity_id=ticket.id,
                source='nexus_bridges',
            )
        except Exception:
            logger.exception('bridge.ticket.created publish failed')

        return Response({
            'ticket_id': str(ticket.id),
            'status': ticket.status,
            'priority': ticket.priority,
        }, status=status.HTTP_201_CREATED)


class BridgeTicketReplyView(BridgeAuthedAPIView):
    """End-customer replies on an existing ticket from the widget."""

    bridge_event_type = 'TICKET_REPLY'

    def post(self, request, ticket_id: str):
        installation = request.bridge_installation
        ticket = Ticket.objects.filter(
            tenant=installation.tenant, id=ticket_id,
        ).first()
        if ticket is None:
            return self._err('ticket not found', code='ticket_not_found',
                             http_status=status.HTTP_404_NOT_FOUND)

        message = (request.data or {}).get('message') or ''
        if not message.strip():
            return self._err('message is required')

        # Record the reply via the context JSON — actual threaded reply
        # models live in nexus_tickets tasks. We append here and fire an
        # event that downstream handlers react to.
        try:
            from apps.nexus_tickets.models import TicketContext
            ctx, _ = TicketContext.objects.get_or_create(
                tenant=installation.tenant,
                ticket=ticket,
                defaults={'context_json': {}},
            )
            replies = ctx.context_json.get('customer_replies') or []
            replies.append({'message': message[:4000],
                            'platform': installation.platform})
            ctx.context_json = {**ctx.context_json, 'customer_replies': replies}
            ctx.save(update_fields=['context_json', 'updated_at'])
        except Exception:
            logger.exception('Failed to append customer reply to TicketContext')

        self._log_event(request, external_event_id=str(ticket.id),
                        result='SUCCESS')
        try:
            publish(
                event_type='bridge.ticket.customer_replied',
                payload={'ticket_id': str(ticket.id),
                         'platform': installation.platform},
                tenant_id=installation.tenant_id,
                entity_type='Ticket',
                entity_id=ticket.id,
                source='nexus_bridges',
            )
        except Exception:
            logger.exception('bridge.ticket.customer_replied publish failed')

        return Response({'ticket_id': str(ticket.id), 'status': ticket.status})
