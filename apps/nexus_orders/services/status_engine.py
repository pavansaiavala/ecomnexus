from apps.nexus_orders.models import (
    VALID_TRANSITIONS,
    Order,
    OrderStatus,
    OrderStatusHistory,
)


class InvalidStatusTransition(Exception):
    pass


class StatusEngine:
    """
    The ONLY place status transitions happen.
    Called from order.transition_to() — never directly from views.
    """

    @classmethod
    def transition(
        cls,
        order: Order,
        new_status: str,
        changed_by=None,
        reason: str = '',
        automation_trigger: str = '',
        metadata: dict = None,
    ) -> OrderStatusHistory:

        # 1. Validate transition is allowed
        allowed = VALID_TRANSITIONS.get(order.status, [])
        if new_status not in allowed:
            raise InvalidStatusTransition(
                f"Cannot transition {order.order_number} "
                f"from {order.status} to {new_status}. "
                f"Allowed: {[s.value for s in allowed]}"
            )

        # 2. Record previous status
        from_status = order.status

        # 3. Apply timestamp for specific transitions
        from django.utils import timezone
        timestamp_map = {
            OrderStatus.CONFIRMED: 'confirmed_at',
            OrderStatus.PACKED: 'packed_at',
            OrderStatus.SHIPPED: 'dispatched_at',
            OrderStatus.DELIVERED: 'delivered_at',
            OrderStatus.CANCELLED: 'cancelled_at',
        }
        if new_status in timestamp_map:
            setattr(order, timestamp_map[new_status], timezone.now())

        # 4. Set cancelled_by if cancelling
        if new_status == OrderStatus.CANCELLED and changed_by:
            order.cancelled_by = changed_by

        # 5. Update status
        order.prev_status = order.status
        order.status = new_status

        update_fields = [
            'status', 'prev_status', 'updated_at',
        ]
        if new_status in timestamp_map:
            update_fields.append(timestamp_map[new_status])
        if new_status == OrderStatus.CANCELLED and changed_by:
            update_fields.append('cancelled_by_id')

        order.save(update_fields=update_fields)

        # 6. Create immutable history record
        history = OrderStatusHistory.objects.create(
            order=order,
            tenant=order.tenant,
            from_status=from_status,
            to_status=new_status,
            changed_by=changed_by,
            reason=reason,
            automation_trigger=automation_trigger,
            metadata=metadata or {},
        )

        # 7. Fire Django signal for side effects (legacy consumers)
        from apps.nexus_orders.signals import order_status_changed
        order_status_changed.send(
            sender=Order,
            order=order,
            from_status=from_status,
            to_status=new_status,
            changed_by=changed_by,
            history=history,
        )

        # 8. Publish to the unified event bus so new subscribers
        # (inventory, tax, fraud, notifications, workflow, websocket) can
        # react without going through legacy signals. Best-effort; bus
        # failures must not block the transition.
        try:
            from apps.nexus_core.events import publish
            publish(
                event_type='order.status_changed',
                payload={
                    'order_id': str(order.pk),
                    'order_number': order.order_number,
                    'from_status': str(from_status),
                    'to_status': str(new_status),
                    'reason': reason or '',
                    'automation_trigger': automation_trigger or '',
                },
                tenant_id=str(order.tenant_id) if getattr(order, 'tenant_id', None) else None,
                entity_type='Order',
                entity_id=str(order.pk),
                source='nexus_orders.status_engine',
                actor_id=str(getattr(changed_by, 'pk', None) or ''),
            )
        except Exception:  # pragma: no cover — best-effort
            import logging
            logging.getLogger(__name__).exception(
                'Failed to publish order.status_changed to event bus'
            )

        return history

    @classmethod
    def can_transition(cls, order: Order, new_status: str) -> bool:
        """Check if a transition is valid without executing it."""
        return new_status in VALID_TRANSITIONS.get(order.status, [])

    @classmethod
    def available_transitions(cls, order: Order) -> list:
        """Return list of valid next statuses for UI display."""
        return VALID_TRANSITIONS.get(order.status, [])
