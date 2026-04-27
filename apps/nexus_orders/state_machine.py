"""
Formal Order State Machine. Transitions are explicit edges with guards, effects,
and permission requirements. Every state change publishes an event on the bus.

Usage:
    from apps.nexus_orders.state_machine import OrderStateMachine

    sm = OrderStateMachine()
    sm.transition(order, event='order.submit', actor=user)
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Callable, List, Optional

from django.core.exceptions import PermissionDenied
from django.db import transaction

logger = logging.getLogger(__name__)


class InvalidTransition(Exception):
    """No transition exists from current state for this event."""


class TransitionGuardFailed(Exception):
    """Transition exists but its guard returned False."""


@dataclass
class Transition:
    from_state: str
    to_state: str
    event: str
    guard: Callable[[object], bool] = field(default=lambda o: True)
    effects: List[Callable] = field(default_factory=list)
    required_permissions: Optional[List[str]] = None


class OrderStateMachine:
    """
    Explicit transition table. Mirrors the existing Order.STATUS choices in
    apps/nexus_orders/models.py. Over time, every status change should route
    through .transition() rather than directly mutating order.status.
    """

    TRANSITIONS: List[Transition] = [
        # Draft → Pending Payment
        Transition(
            from_state='DRAFT',
            to_state='PENDING_PAYMENT',
            event='order.submit',
            guard=lambda o: bool(getattr(o, 'line_items', None) and o.line_items.exists()),
            required_permissions=['order.create'],
        ),
        # Pending Payment → Confirmed (payment captured)
        Transition(
            from_state='PENDING_PAYMENT',
            to_state='CONFIRMED',
            event='payment.captured',
            guard=lambda o: (o.total_paid_paise or 0) >= (o.grand_total_paise or 0),
        ),
        # Pending Payment → Cancelled
        Transition(
            from_state='PENDING_PAYMENT',
            to_state='CANCELLED',
            event='order.cancel',
            required_permissions=['order.cancel'],
        ),
        # Confirmed → Processing
        Transition(
            from_state='CONFIRMED',
            to_state='PROCESSING',
            event='warehouse.allocate',
            required_permissions=['warehouse.operate'],
        ),
        # Processing → Pick Assigned
        Transition(
            from_state='PROCESSING',
            to_state='PICK_ASSIGNED',
            event='picker.assigned',
            required_permissions=['warehouse.operate'],
        ),
        # Pick Assigned → Picked
        Transition(
            from_state='PICK_ASSIGNED',
            to_state='PICKED',
            event='picker.completed',
            required_permissions=['warehouse.operate'],
        ),
        # Picked → Packed
        Transition(
            from_state='PICKED',
            to_state='PACKED',
            event='order.pack',
            required_permissions=['warehouse.operate'],
        ),
        # Processing → Packed (legacy direct path, kept for backward compat)
        Transition(
            from_state='PROCESSING',
            to_state='PACKED',
            event='order.pack',
            required_permissions=['warehouse.operate'],
        ),
        # Packed → Ready to Ship
        Transition(
            from_state='PACKED',
            to_state='READY_FOR_PICKUP',
            event='order.label_printed',
            required_permissions=['warehouse.operate'],
        ),
        # Ready to Ship → Shipped
        Transition(
            from_state='READY_FOR_PICKUP',
            to_state='SHIPPED',
            event='order.manifest_closed',
            required_permissions=['warehouse.operate'],
        ),
        # Shipped → In Logistics (carrier picked up)
        Transition(
            from_state='SHIPPED',
            to_state='IN_LOGISTICS',
            event='carrier.pickup_confirmed',
        ),
        # In Logistics → Out For Delivery
        Transition(
            from_state='IN_LOGISTICS',
            to_state='OUT_FOR_DELIVERY',
            event='carrier.out_for_delivery',
        ),
        # Out For Delivery → Delivered
        Transition(
            from_state='OUT_FOR_DELIVERY',
            to_state='DELIVERED',
            event='carrier.delivered',
        ),
        # Out For Delivery → NDR
        Transition(
            from_state='OUT_FOR_DELIVERY',
            to_state='UNDELIVERED_NDR',
            event='carrier.ndr',
        ),
        # NDR → Out For Delivery (re-attempt)
        Transition(
            from_state='UNDELIVERED_NDR',
            to_state='OUT_FOR_DELIVERY',
            event='ndr.reattempt',
            required_permissions=['order.operate'],
        ),
        # NDR → RTO
        Transition(
            from_state='UNDELIVERED_NDR',
            to_state='RTO_INITIATED',
            event='ndr.abandon',
            required_permissions=['order.operate'],
        ),
        # RTO Flow
        Transition(
            from_state='RTO_INITIATED',
            to_state='RTO_IN_TRANSIT',
            event='rto.shipped_back',
        ),
        Transition(
            from_state='RTO_IN_TRANSIT',
            to_state='RTO_DELIVERED',
            event='rto.delivered',
        ),
        # Returns (post-delivery)
        Transition(
            from_state='DELIVERED',
            to_state='RETURN_REQUESTED',
            event='return.created',
        ),
        Transition(
            from_state='RETURN_REQUESTED',
            to_state='RETURN_IN_TRANSIT',
            event='return.pickup_scheduled',
        ),
        Transition(
            from_state='RETURN_IN_TRANSIT',
            to_state='RETURN_RECEIVED',
            event='return.received_at_warehouse',
        ),
        Transition(
            from_state='RETURN_RECEIVED',
            to_state='REFUNDED',
            event='refund.completed',
        ),
        # Cancellation from any active state
        Transition(
            from_state='CONFIRMED',
            to_state='CANCELLED',
            event='order.cancel',
            required_permissions=['order.cancel'],
        ),
        Transition(
            from_state='PROCESSING',
            to_state='CANCELLED',
            event='order.cancel',
            required_permissions=['order.cancel'],
        ),
        # Payment failed
        Transition(
            from_state='PENDING_PAYMENT',
            to_state='PAYMENT_FAILED',
            event='payment.failed',
        ),
        # Payment retry (back to pending)
        Transition(
            from_state='PAYMENT_FAILED',
            to_state='PENDING_PAYMENT',
            event='payment.retry',
        ),
        # Fraud hold
        Transition(
            from_state='PENDING_PAYMENT',
            to_state='UNDER_REVIEW',
            event='fraud.flagged',
        ),
        Transition(
            from_state='UNDER_REVIEW',
            to_state='CONFIRMED',
            event='fraud.cleared',
            required_permissions=['order.fraud_review'],
        ),
        Transition(
            from_state='UNDER_REVIEW',
            to_state='CANCELLED',
            event='fraud.confirmed',
            required_permissions=['order.fraud_review'],
        ),
    ]

    @classmethod
    def valid_transitions_from(cls, state: str) -> List[Transition]:
        return [t for t in cls.TRANSITIONS if t.from_state == state]

    @classmethod
    def all_states(cls) -> List[str]:
        states = set()
        for t in cls.TRANSITIONS:
            states.add(t.from_state)
            states.add(t.to_state)
        return sorted(states)

    @classmethod
    def transition(cls, order, event: str, actor=None, context: Optional[dict] = None):
        """
        Apply a transition. Atomically updates status, appends history row,
        fires effects, publishes event on the bus.
        """
        context = context or {}
        current = order.status

        candidates = [t for t in cls.TRANSITIONS if t.from_state == current and t.event == event]
        if not candidates:
            raise InvalidTransition(
                f"No transition from {current!r} for event {event!r}"
            )
        trans = candidates[0]

        # Guard
        if not trans.guard(order):
            raise TransitionGuardFailed(
                f"Guard failed: {current} → {trans.to_state} (event={event})"
            )

        # Permission
        if trans.required_permissions and actor is not None:
            user_perms = getattr(actor, 'get_all_permissions', lambda: set())()
            missing = [p for p in trans.required_permissions if p not in user_perms]
            if missing and not getattr(actor, 'is_superuser', False):
                raise PermissionDenied(
                    f"Missing permissions for {event}: {missing}"
                )

        # Atomic state change + history + effects
        from apps.nexus_orders.models import OrderStatusHistory
        with transaction.atomic():
            old = order.status
            order.status = trans.to_state
            order.save(update_fields=['status', 'updated_at'])

            try:
                OrderStatusHistory.objects.create(
                    tenant=order.tenant,
                    order=order,
                    from_status=old,
                    to_status=trans.to_state,
                    changed_by=actor if (actor and getattr(actor, 'pk', None)) else None,
                    reason=context.get('reason', event),
                )
            except Exception:
                logger.exception('Failed to append OrderStatusHistory')

            for effect in trans.effects:
                try:
                    effect(order, context)
                except Exception:
                    logger.exception('Effect raised during transition %s → %s', old, trans.to_state)

        # Publish event (outside atomic block so handlers see committed state)
        try:
            from apps.nexus_core.events import publish
            publish(
                'order.status_changed',
                payload={
                    'order_id': str(order.pk),
                    'from_status': old,
                    'to_status': trans.to_state,
                    'event': event,
                },
                tenant_id=str(order.tenant_id) if getattr(order, 'tenant_id', None) else None,
                entity_type='Order',
                entity_id=str(order.pk),
                source='nexus_orders.state_machine',
                actor_id=str(actor.pk) if (actor and getattr(actor, 'pk', None)) else None,
            )
        except Exception:
            logger.exception('Failed to publish order.status_changed event')

        return order
