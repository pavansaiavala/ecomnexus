"""
Django signals for nexus_core.

Signals:
- WorkflowRule post_save: trigger version snapshot creation
- Tenant pre_delete: block deletion when active financial records exist
"""

import logging
from django.db import models as db_models
from django.db.models.signals import post_save, pre_delete
from django.dispatch import receiver

logger = logging.getLogger(__name__)


@receiver(pre_delete, sender='nexus_core.Tenant')
def protect_tenant_with_financial_records(sender, instance, **kwargs):
    """
    Block tenant deletion when active financial records exist.
    Prevents accidental cascade-delete of orders/payments that span billing history.
    """
    from django.db.models import ProtectedError

    active_order_statuses = (
        'PENDING_PAYMENT', 'CONFIRMED', 'PROCESSING', 'PICK_ASSIGNED',
        'PICKED', 'PACKED', 'READY_FOR_PICKUP', 'SHIPPED', 'IN_LOGISTICS',
        'OUT_FOR_DELIVERY',
    )

    # Lazy imports to avoid circular deps at module load
    try:
        from apps.nexus_orders.models import Order
        open_orders = Order.objects.filter(
            tenant=instance,
            status__in=active_order_statuses,
            is_deleted=False,
        ).count()
        if open_orders:
            raise ProtectedError(
                f'Cannot delete tenant "{instance.name}": {open_orders} active order(s) exist.',
                set(),
            )
    except ImportError:
        pass

    try:
        from apps.nexus_payments.models import Payment
        open_payments = Payment.objects.filter(
            tenant=instance,
            status__in=('INITIATED', 'PROCESSING', 'CAPTURED'),
        ).count()
        if open_payments:
            raise ProtectedError(
                f'Cannot delete tenant "{instance.name}": {open_payments} active payment(s) exist.',
                set(),
            )
    except ImportError:
        pass


@receiver(post_save, sender='nexus_core.WorkflowRule')
def on_workflow_rule_save(sender, instance, created, **kwargs):
    """
    After a WorkflowRule is saved:
    1. Invalidate rule cache for this trigger_event
    2. Create a version snapshot asynchronously
    """
    from apps.nexus_core.services.event_bus import EventBus
    from apps.nexus_core.tasks import version_workflow_rule

    # Invalidate cache for this event type
    EventBus.invalidate_rule_cache(str(instance.tenant_id), instance.trigger_event)

    # Create version snapshot async
    version_workflow_rule.delay(str(instance.id), str(instance.tenant_id))
