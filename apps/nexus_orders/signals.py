import django.dispatch
from django.dispatch import receiver

from apps.nexus_orders.models import OrderStatus, PaymentStatus

# Custom signals
order_status_changed = django.dispatch.Signal()
# Provides: order, from_status, to_status, changed_by, history

order_created = django.dispatch.Signal()
# Provides: order


# Signal receivers — each calls a Celery task, no logic in receiver

@receiver(order_status_changed)
def on_status_changed(sender, order, from_status, to_status, **kwargs):
    """
    Routes to the correct Celery task based on the new status.
    Receivers are thin — they only dispatch tasks.
    All business logic lives in the tasks.
    """
    from apps.nexus_orders import tasks

    # CONFIRMED — payment verified, begin fulfilment
    if to_status == OrderStatus.CONFIRMED:
        tasks.on_order_confirmed.delay(
            str(order.id), str(order.tenant_id)
        )

    # CANCELLED — reverse inventory, trigger refund if prepaid
    elif to_status == OrderStatus.CANCELLED:
        tasks.on_order_cancelled.delay(
            str(order.id), str(order.tenant_id)
        )

    # PACKED — inventory decremented (goods leave warehouse bucket)
    elif to_status == OrderStatus.PACKED:
        tasks.on_order_packed.delay(
            str(order.id), str(order.tenant_id)
        )

    # SHIPPED — notify customer with tracking link
    elif to_status == OrderStatus.SHIPPED:
        tasks.on_order_shipped.delay(
            str(order.id), str(order.tenant_id)
        )

    # OUT_FOR_DELIVERY — notify customer
    elif to_status == OrderStatus.OUT_FOR_DELIVERY:
        tasks.on_order_ofd.delay(
            str(order.id), str(order.tenant_id)
        )

    # DELIVERED — notify customer, start return window timer,
    # trigger warranty record creation, trigger review request (3 days)
    elif to_status == OrderStatus.DELIVERED:
        tasks.on_order_delivered.delay(
            str(order.id), str(order.tenant_id)
        )

    # RTO_INITIATED — notify customer, reverse inventory when RTO_DELIVERED
    elif to_status == OrderStatus.RTO_INITIATED:
        tasks.on_rto_initiated.delay(
            str(order.id), str(order.tenant_id)
        )

    elif to_status == OrderStatus.RTO_DELIVERED:
        tasks.on_rto_delivered.delay(
            str(order.id), str(order.tenant_id)
        )

    # Always: send status update notification per comm_channel
    tasks.send_order_notification.delay(
        str(order.id), str(order.tenant_id),
        from_status, to_status
    )

    # Always: create audit log entry
    tasks.create_order_audit_log.delay(
        str(order.id), str(order.tenant_id),
        from_status, to_status
    )


@receiver(order_created)
def on_order_created(sender, order, **kwargs):
    from apps.nexus_orders import tasks

    # Fraud score check for COD orders
    if order.is_cod:
        tasks.run_cod_risk_assessment.delay(
            str(order.id), str(order.tenant_id)
        )
    # Auto-confirm if payment already captured (prepaid webhook arrived first)
    if order.payment_status == PaymentStatus.PAID:
        tasks.auto_confirm_paid_order.delay(
            str(order.id), str(order.tenant_id)
        )

    # Publish order.created event to workflow engine
    try:
        from apps.nexus_core.services.event_bus import EventBus
        EventBus.publish(
            tenant=order.tenant,
            event_type='order.created',
            entity_type='Order',
            entity_id=str(order.id),
            payload={
                'order_number': order.order_number,
                'grand_total_paise': order.grand_total_paise,
                'payment_method': order.payment_method,
                'is_cod': order.is_cod,
                'channel': order.channel,
                'customer_id': str(order.customer_id),
                'ai_risk_score': getattr(order, 'ai_risk_score', 0),
            },
        )
    except Exception:
        pass  # Event bus failure must never break order creation


@receiver(order_created)
def on_order_created_index_rag(sender, order, **kwargs):
    """Index new order into ChromaDB for Zeron RAG search."""
    try:
        from apps.nexus_zeron.tasks import index_order_for_rag

        index_order_for_rag.delay(str(order.id), str(order.tenant_id))
    except ImportError:
        pass
