"""
Signal receivers that fan Order/Return/Ticket status changes out to
every active BridgeInstallation for the tenant as outbound webhooks.

Signals wire up at apps.ready() time (see apps.py).
"""
from __future__ import annotations

import logging

from django.db.models.signals import post_save
from django.dispatch import receiver

logger = logging.getLogger('nexus.bridges.signals')


def _dispatch(tenant_id, event_type: str, payload: dict) -> None:
    from apps.nexus_bridges.models import BridgeInstallation
    from apps.nexus_bridges.services.webhook_sender import send_webhook

    try:
        installations = list(BridgeInstallation.objects.filter(
            tenant_id=tenant_id, status='ACTIVE', is_deleted=False,
        ))
    except Exception:
        logger.exception('Failed to load BridgeInstallations for fan-out')
        return

    for inst in installations:
        try:
            send_webhook(inst, event_type, payload)
        except Exception:
            logger.exception(
                'send_webhook failed for installation=%s event=%s',
                inst.id, event_type,
            )


# Import receivers with resilience — if a target model is not in
# INSTALLED_APPS yet (e.g., during migrations), we no-op.

def _wire_order():
    try:
        from apps.nexus_orders.models import Order
    except Exception:
        return

    @receiver(post_save, sender=Order, dispatch_uid='nexus_bridges.order_post_save')
    def on_order_saved(sender, instance, created, **kwargs):
        if not getattr(instance, 'tenant_id', None):
            return
        payload = {
            'nexus_order_id': str(instance.id),
            'order_number': instance.order_number,
            'status': instance.status,
            'external_order_id': instance.external_order_id,
            'created': bool(created),
        }
        event = 'order.created' if created else 'order.updated'
        _dispatch(instance.tenant_id, event, payload)


def _wire_return():
    try:
        from apps.nexus_returns.models import Return
    except Exception:
        return

    @receiver(post_save, sender=Return, dispatch_uid='nexus_bridges.return_post_save')
    def on_return_saved(sender, instance, created, **kwargs):
        if not getattr(instance, 'tenant_id', None):
            return
        payload = {
            'nexus_return_id': str(instance.id),
            'nexus_order_id': str(instance.order_id),
            'status': instance.status,
            'created': bool(created),
        }
        _dispatch(instance.tenant_id, 'return.updated', payload)


def _wire_ticket():
    try:
        from apps.nexus_tickets.models import Ticket
    except Exception:
        return

    @receiver(post_save, sender=Ticket, dispatch_uid='nexus_bridges.ticket_post_save')
    def on_ticket_saved(sender, instance, created, **kwargs):
        if not getattr(instance, 'tenant_id', None):
            return
        payload = {
            'ticket_id': str(instance.id),
            'status': instance.status,
            'priority': instance.priority,
            'created': bool(created),
        }
        _dispatch(instance.tenant_id, 'ticket.updated', payload)


_wire_order()
_wire_return()
_wire_ticket()
