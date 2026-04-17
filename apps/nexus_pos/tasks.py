import logging
import random
import string
from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def generate_click_collect_otp(self, click_collect_id: str, tenant_id: str):
    """
    Generate 6-digit OTP for Click & Collect order pickup verification.
    Sends OTP to customer via SMS/WhatsApp. Stores in ClickCollectOrder.collection_otp.
    """
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_pos.models import ClickCollectOrder

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        cc_order = ClickCollectOrder.objects.get(id=click_collect_id, tenant=tenant)
        otp = ''.join(random.choices(string.digits, k=6))
        cc_order.collection_otp = otp
        cc_order.ready_at = timezone.now()
        cc_order.save(update_fields=['collection_otp', 'ready_at', 'updated_at'])

        # Send OTP via notification
        try:
            from apps.nexus_orders.models import Order
            order = Order.objects.filter(id=cc_order.order_id, tenant=tenant).first()
            if order and order.customer:
                from apps.nexus_notifications.models import NotificationTemplate
                from apps.nexus_notifications.tasks import send_notification
                template = NotificationTemplate.objects.filter(
                    tenant=tenant, event_type='CLICK_COLLECT_OTP', is_active=True,
                ).first()
                if template:
                    send_notification.delay(
                        tenant_id=str(tenant.id),
                        template_id=str(template.id),
                        recipient_phone=order.customer.phone,
                        recipient_email=order.customer.email,
                        context={'otp': otp, 'store': cc_order.store,
                                 'order_number': order.order_number},
                    )
        except Exception:
            logger.warning('OTP notification failed for %s', click_collect_id)

        logger.info('Click & Collect OTP generated for %s: %s', click_collect_id, otp)
    except Exception as exc:
        logger.exception('generate_click_collect_otp failed: %s', click_collect_id)
        raise self.retry(exc=exc, countdown=30)


@shared_task(bind=True, max_retries=3)
def close_pos_session(self, session_id: str, tenant_id: str, cash_closing_paise: int):
    """
    Close a POS session and compute reconciliation summary.
    Updates POSSession with closing cash, sales total, and discrepancy.
    """
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_pos.models import POSSession
        from django.db.models import Sum

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        session = POSSession.objects.get(id=session_id, tenant=tenant)
        if session.closed_at:
            logger.info('POS session %s already closed', session_id)
            return

        # Calculate total sales
        sales_total = session.sales.aggregate(total=Sum('total_paise'))['total'] or 0

        # Calculate cash-only sales for discrepancy check
        cash_sales = session.sales.filter(payment_method='CASH').aggregate(
            total=Sum('total_paise')
        )['total'] or 0

        discrepancy = cash_closing_paise - (session.cash_opening_paise + cash_sales)

        session.closed_at          = timezone.now()
        session.cash_closing_paise = cash_closing_paise
        session.sales_total_paise  = sales_total
        session.discrepancy_paise  = discrepancy
        session.save(update_fields=[
            'closed_at', 'cash_closing_paise', 'sales_total_paise',
            'discrepancy_paise', 'updated_at'
        ])

        logger.info(
            'POS session %s closed: sales=₹%d, discrepancy=₹%d',
            session_id, sales_total // 100, discrepancy // 100
        )
    except Exception as exc:
        logger.exception('close_pos_session failed: %s', session_id)
        raise self.retry(exc=exc, countdown=60)
