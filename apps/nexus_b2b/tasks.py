import logging
from celery import shared_task
from django.utils import timezone
logger = logging.getLogger(__name__)


@shared_task
def check_b2b_payment_due_alerts():
    """
    Celery Beat — daily at 08:00.
    Finds B2BInvoice records with due_date approaching or past.
    T-7 days: first reminder. T-1 day: second reminder. T+0: PAYMENT_DUE.
    T+30: OVERDUE. T+30 + account on_hold.
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_core.managers import set_current_tenant
    from apps.nexus_core.services.event_bus import EventBus
    from apps.nexus_b2b.models import B2BInvoice
    from datetime import timedelta

    today = timezone.now().date()
    reminder7  = today + timedelta(days=7)
    reminder1  = today + timedelta(days=1)

    for tenant in Tenant.objects.filter(is_active=True):
        set_current_tenant(tenant)
        invoices = B2BInvoice.objects.filter(
            tenant=tenant,
            status__in=['ISSUED', 'PAYMENT_DUE', 'PARTIALLY_PAID'],
        )
        for inv in invoices:
            if not inv.due_date:
                continue
            try:
                days_until = (inv.due_date - today).days
                if days_until <= 0 and inv.status == 'ISSUED':
                    inv.status = 'PAYMENT_DUE'
                    inv.save(update_fields=['status', 'updated_at'])
                    EventBus.publish(tenant=tenant, event_type='b2b.payment_due',
                        entity_type='B2BInvoice', entity_id=str(inv.id),
                        payload={'invoice_number': inv.invoice_number, 'total_paise': inv.total_paise,
                                 'outstanding_paise': inv.outstanding_paise, 'days_overdue': 0})
                elif days_until in (7, 1):
                    inv.reminder_sent_count += 1
                    inv.save(update_fields=['reminder_sent_count', 'updated_at'])
                    EventBus.publish(tenant=tenant, event_type='b2b.payment_reminder',
                        entity_type='B2BInvoice', entity_id=str(inv.id),
                        payload={'invoice_number': inv.invoice_number, 'days_until': days_until,
                                 'outstanding_paise': inv.outstanding_paise})
                days_overdue = (today - inv.due_date).days if today > inv.due_date else 0
                if days_overdue >= 30 and inv.status != 'OVERDUE':
                    inv.status = 'OVERDUE'
                    inv.save(update_fields=['status', 'updated_at'])
                    EventBus.publish(tenant=tenant, event_type='b2b.invoice_overdue',
                        entity_type='B2BInvoice', entity_id=str(inv.id),
                        payload={'invoice_number': inv.invoice_number, 'days_overdue': days_overdue,
                                 'outstanding_paise': inv.outstanding_paise})
            except Exception:
                logger.exception('check_b2b_payment_due_alerts: error for invoice %s', inv.id)


@shared_task(bind=True, max_retries=3)
def process_b2b_order_confirmed(self, order_id: str, tenant_id: str):
    """
    Called from on_order_confirmed for B2B orders.
    Runs approval evaluation and credit reservation.
    """
    try:
        from apps.nexus_core.models import Tenant
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_orders.models import Order
        from apps.nexus_b2b.services.approval_service import ApprovalService
        from apps.nexus_b2b.services.credit_service import CreditService, CreditLimitExceeded

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
        order = Order.objects.get(id=order_id, tenant=tenant)
        if not order.b2b_account_id:
            return  # Not a B2B order
        record = ApprovalService.create_approval_request(order)
        if record is None:
            # Auto-approved — reserve credit
            try:
                CreditService.reserve_credit(order)
            except CreditLimitExceeded as exc:
                logger.warning('B2B credit exceeded for order %s: %s', order_id, exc)
    except Exception as exc:
        logger.exception('process_b2b_order_confirmed failed for %s: %s', order_id, exc)
        raise self.retry(exc=exc, countdown=60)
