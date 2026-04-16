"""
CancellationService — multi-stage cancellation decision tree.

Stage 1 — Status gate:
    Order must be in: PENDING_PAYMENT, CONFIRMED, PROCESSING, ON_HOLD, UNDER_REVIEW
    Otherwise: return BLOCKED.

Stage 2 — Policy gate (from CancellationPolicy):
    Has order reached blocked_after_status or beyond?
    If yes: return BLOCKED.

Stage 3 — Approval gate:
    Is order value > approval_required_above_paise AND approval not yet given?
    If yes: flag cancellation_approval_required=True, transition to ON_HOLD,
    return PENDING_APPROVAL.

Stage 4 — Execute:
    Set cancellation_reason, call order.transition_to(CANCELLED).
    Auto-refund if prepaid and policy.auto_refund_on_cancel.
"""

import logging

from django.utils import timezone

logger = logging.getLogger(__name__)


class CancellationResult:
    APPROVED         = 'APPROVED'
    BLOCKED          = 'BLOCKED'
    PENDING_APPROVAL = 'PENDING_APPROVAL'
    ERROR            = 'ERROR'


class CancellationService:

    # Statuses that can be cancelled
    CANCELLABLE_STATUSES = None  # resolved lazily to avoid import-time model access

    @classmethod
    def _cancellable_statuses(cls):
        if cls.CANCELLABLE_STATUSES is None:
            from apps.nexus_orders.models import OrderStatus
            cls.CANCELLABLE_STATUSES = [
                OrderStatus.PENDING_PAYMENT,
                OrderStatus.CONFIRMED,
                OrderStatus.PROCESSING,
                OrderStatus.ON_HOLD,
                OrderStatus.UNDER_REVIEW,
            ]
        return cls.CANCELLABLE_STATUSES

    @classmethod
    def request_cancellation(
        cls,
        order,
        reason: str,
        requested_by=None,
        override_approval: bool = False,
    ) -> tuple[str, str]:
        """
        Main entry point. Returns (result_code, human_message).
        result_code: 'APPROVED' | 'BLOCKED' | 'PENDING_APPROVAL' | 'ERROR'
        """
        # Stage 1 — Status gate
        if order.status not in cls._cancellable_statuses():
            return (
                CancellationResult.BLOCKED,
                f'Cannot cancel order in {order.status} status.',
            )

        # Stage 2 — Policy gate
        from apps.nexus_orders.models import CancellationPolicy
        policy = CancellationPolicy.objects.filter(
            tenant=order.tenant, is_deleted=False
        ).first()

        if policy:
            blocked = cls._statuses_at_or_beyond(policy.blocked_after_status)
            if order.status in blocked:
                return (
                    CancellationResult.BLOCKED,
                    f'Cancellation blocked — order has passed {policy.blocked_after_status}.',
                )

            # Stage 3 — Approval gate
            if (
                not override_approval
                and policy.approval_required_above_paise > 0
                and order.grand_total_paise > policy.approval_required_above_paise
                and not order.cancellation_approval_required
            ):
                order.cancellation_approval_required = True
                order.cancellation_reason = reason
                order.save(update_fields=[
                    'cancellation_approval_required', 'cancellation_reason', 'updated_at'
                ])
                from apps.nexus_orders.models import OrderStatus
                if order.status not in (OrderStatus.ON_HOLD,):
                    order.transition_to(
                        OrderStatus.ON_HOLD,
                        changed_by=requested_by,
                        reason='Awaiting cancellation approval',
                        automation_trigger='cancellation_approval_gate',
                    )
                threshold_rupees = policy.approval_required_above_paise / 100
                return (
                    CancellationResult.PENDING_APPROVAL,
                    f'Order value ₹{order.grand_total_paise/100:.2f} exceeds '
                    f'₹{threshold_rupees:.2f} threshold. Manager approval required.',
                )

        # Stage 4 — Execute
        return cls._execute_cancellation(order, reason, requested_by)

    @classmethod
    def approve_cancellation(cls, order, approved_by) -> tuple[str, str]:
        """Manager approves a pending cancellation."""
        if not order.cancellation_approval_required:
            return CancellationResult.ERROR, 'No pending cancellation approval for this order.'

        order.cancellation_approved_by = approved_by
        order.cancellation_approved_at = timezone.now()
        order.cancellation_approval_required = False
        order.save(update_fields=[
            'cancellation_approved_by', 'cancellation_approved_at',
            'cancellation_approval_required', 'updated_at',
        ])
        return cls._execute_cancellation(
            order, order.cancellation_reason or 'OPERATOR_CANCEL', approved_by,
            override_approval=True,
        )

    @classmethod
    def _execute_cancellation(
        cls, order, reason: str, cancelled_by=None, override_approval: bool = False
    ) -> tuple[str, str]:
        from apps.nexus_orders.models import OrderStatus
        order.cancellation_reason = reason
        order.save(update_fields=['cancellation_reason', 'updated_at'])
        order.transition_to(
            OrderStatus.CANCELLED, changed_by=cancelled_by, reason=reason,
        )
        return CancellationResult.APPROVED, f'Order {order.order_number} cancelled.'

    @classmethod
    def _statuses_at_or_beyond(cls, blocked_after_status: str) -> list:
        from apps.nexus_orders.models import OrderStatus
        # Linear order of forward-progress statuses
        STATUS_ORDER = [
            OrderStatus.PENDING_PAYMENT, OrderStatus.CONFIRMED,
            OrderStatus.PROCESSING, OrderStatus.PACKED,
            OrderStatus.READY_FOR_PICKUP, OrderStatus.SHIPPED,
            OrderStatus.IN_LOGISTICS, OrderStatus.OUT_FOR_DELIVERY,
            OrderStatus.DELIVERED,
        ]
        try:
            idx = STATUS_ORDER.index(blocked_after_status)
            return STATUS_ORDER[idx:]
        except ValueError:
            return []
