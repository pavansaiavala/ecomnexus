from apps.nexus_orders.models import (
    Order,
    OrderStatus,
    OrderStatusHistory,
    VALID_TRANSITIONS,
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

        # 7. Fire Django signal for side effects
        from apps.nexus_orders.signals import order_status_changed
        order_status_changed.send(
            sender=Order,
            order=order,
            from_status=from_status,
            to_status=new_status,
            changed_by=changed_by,
            history=history,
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
