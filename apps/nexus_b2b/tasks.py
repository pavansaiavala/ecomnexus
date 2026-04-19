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


# ── B2B-060: Consolidated Invoicing ────────────────────────────────────────

@shared_task(bind=True, max_retries=3)
def consolidate_b2b_invoices(self, tenant_id: str, year: int = None, month: int = None):
    """
    B2B-060: Generate a single consolidated invoice for each B2B account with
    consolidation_enabled=True, covering all orders delivered in the prior calendar month.

    - Runs on day 1 of each month (or for an explicit year/month override).
    - Invoice numbering: CONS-{YYYY}-{MM}-{seq:06d}
    - Idempotent: if a ConsolidatedInvoice already exists for (tenant, b2b_account,
      period_year, period_month), it is skipped.
    - Updates B2BAccount.outstanding_paise.
    - Emits b2b.invoice.consolidated workflow event.
    """
    try:
        from django.db import transaction
        from django.db.models import Sum

        from apps.nexus_core.models import Tenant
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.services.event_bus import EventBus
        from apps.nexus_b2b.models import B2BAccount, ConsolidatedInvoice
        from apps.nexus_orders.models import Order, OrderStatus

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        now = timezone.now()
        # Default to prior month
        if year is None or month is None:
            if now.month == 1:
                period_year, period_month = now.year - 1, 12
            else:
                period_year, period_month = now.year, now.month - 1
        else:
            period_year, period_month = year, month

        import calendar
        period_start = timezone.datetime(period_year, period_month, 1, tzinfo=timezone.utc)
        last_day = calendar.monthrange(period_year, period_month)[1]
        period_end = timezone.datetime(period_year, period_month, last_day, 23, 59, 59, tzinfo=timezone.utc)

        accounts = B2BAccount.objects.filter(
            tenant=tenant,
            consolidation_enabled=True,
            is_deleted=False,
        )

        created_count = 0
        for account in accounts:
            # Idempotency: skip if already generated
            if ConsolidatedInvoice.objects.filter(
                tenant=tenant,
                b2b_account=account,
                period_year=period_year,
                period_month=period_month,
            ).exists():
                logger.info(
                    'consolidate_b2b_invoices: skipping %s %d-%02d (already exists)',
                    account.company_name, period_year, period_month,
                )
                continue

            # Find delivered orders in the period
            orders = Order.objects.filter(
                tenant=tenant,
                b2b_account=account,
                status=OrderStatus.DELIVERED,
                delivered_at__gte=period_start,
                delivered_at__lte=period_end,
                is_deleted=False,
            ).order_by('delivered_at')

            if not orders.exists():
                logger.info(
                    'consolidate_b2b_invoices: no delivered orders for %s %d-%02d — skipping',
                    account.company_name, period_year, period_month,
                )
                continue

            with transaction.atomic():
                # Build line items
                line_items = []
                total_paise = 0
                cgst_paise = 0
                sgst_paise = 0
                igst_paise = 0

                for order in orders:
                    line = {
                        'order_id': str(order.id),
                        'order_number': order.order_number,
                        'delivered_at': order.delivered_at.isoformat() if order.delivered_at else None,
                        'subtotal_paise': order.subtotal_paise,
                        'cgst_paise': order.cgst_paise,
                        'sgst_paise': order.sgst_paise,
                        'igst_paise': order.igst_paise,
                        'total_paise': order.grand_total_paise,
                    }
                    line_items.append(line)
                    total_paise += order.grand_total_paise
                    cgst_paise  += order.cgst_paise
                    sgst_paise  += order.sgst_paise
                    igst_paise  += order.igst_paise

                # Generate gapless CONS-{YYYY}-{MM}-{seq:06d} number.
                # We maintain a dedicated counter row keyed on (tenant, year=period_year, month=period_month+100)
                # so CONS sequences are separate from regular INV sequences.
                from django.db import connection as _conn
                _cons_month_key = period_month + 100  # offset to avoid collision with INV counters
                with _conn.cursor() as _cur:
                    _cur.execute(
                        '''
                        SELECT last_sequence FROM nexus_core_invoicecounter
                        WHERE tenant_id = %s AND year = %s AND month = %s
                        FOR UPDATE
                        ''',
                        [str(tenant.id), period_year, _cons_month_key]
                    )
                    _row = _cur.fetchone()
                    if _row:
                        _seq = _row[0] + 1
                        _cur.execute(
                            'UPDATE nexus_core_invoicecounter SET last_sequence = %s '
                            'WHERE tenant_id = %s AND year = %s AND month = %s',
                            [_seq, str(tenant.id), period_year, _cons_month_key],
                        )
                    else:
                        _seq = 1
                        _cur.execute(
                            'INSERT INTO nexus_core_invoicecounter (tenant_id, year, month, last_sequence) '
                            'VALUES (%s, %s, %s, %s)',
                            [str(tenant.id), period_year, _cons_month_key, _seq],
                        )
                invoice_number = f'CONS-{period_year}-{period_month:02d}-{_seq:06d}'

                consolidated = ConsolidatedInvoice.objects.create(
                    tenant=tenant,
                    b2b_account=account,
                    invoice_number=invoice_number,
                    period_year=period_year,
                    period_month=period_month,
                    status='ISSUED',
                    total_paise=total_paise,
                    cgst_paise=cgst_paise,
                    sgst_paise=sgst_paise,
                    igst_paise=igst_paise,
                    line_items_json=line_items,
                )

                # Update outstanding balance on B2B account
                account.outstanding_paise += total_paise
                account.save(update_fields=['outstanding_paise', 'updated_at'])

                # Email to billing contact (non-blocking)
                _email_consolidated_invoice(tenant, account, consolidated)

                # Emit workflow event
                EventBus.publish(
                    tenant=tenant,
                    event_type='b2b.invoice.consolidated',
                    entity_type='ConsolidatedInvoice',
                    entity_id=str(consolidated.id),
                    payload={
                        'invoice_number': invoice_number,
                        'b2b_account_id': str(account.id),
                        'company_name': account.company_name,
                        'period_year': period_year,
                        'period_month': period_month,
                        'total_paise': total_paise,
                        'order_count': len(line_items),
                    },
                )

                created_count += 1
                logger.info(
                    'consolidate_b2b_invoices: created %s for %s (%d orders, ₹%.2f)',
                    invoice_number, account.company_name, len(line_items), total_paise / 100,
                )

        logger.info(
            'consolidate_b2b_invoices: created %d consolidated invoices for tenant %s %d-%02d',
            created_count, tenant_id, period_year, period_month,
        )

    except Exception as exc:
        logger.exception('consolidate_b2b_invoices failed for tenant %s: %s', tenant_id, exc)
        raise self.retry(exc=exc, countdown=300)


@shared_task
def consolidate_all_tenant_b2b_invoices():
    """
    Celery Beat wrapper — runs consolidate_b2b_invoices for all active tenants.
    Scheduled for day 1 of each month.
    """
    from apps.nexus_core.models import Tenant
    for tenant in Tenant.objects.filter(is_active=True):
        consolidate_b2b_invoices.delay(str(tenant.id))


def _email_consolidated_invoice(tenant, account, consolidated):
    """Email consolidated invoice PDF to billing contact. Non-critical."""
    try:
        billing_email = account.billing_contact_email
        if not billing_email:
            logger.warning(
                '_email_consolidated_invoice: no billing_contact_email for account %s',
                account.id,
            )
            return

        from apps.nexus_notifications.models import NotificationTemplate
        from apps.nexus_notifications.tasks import send_notification

        template = NotificationTemplate.objects.filter(
            tenant=tenant,
            event_type='B2B_CONSOLIDATED_INVOICE',
            is_active=True,
        ).first()
        if not template:
            logger.info(
                '_email_consolidated_invoice: no B2B_CONSOLIDATED_INVOICE template for tenant %s',
                tenant.id,
            )
            return

        send_notification.delay(
            tenant_id=str(tenant.id),
            template_id=str(template.id),
            recipient_email=billing_email,
            recipient_phone='',
            context={
                'company_name': account.company_name,
                'invoice_number': consolidated.invoice_number,
                'period': f'{consolidated.period_year}-{consolidated.period_month:02d}',
                'total_paise': consolidated.total_paise,
                'order_count': len(consolidated.line_items_json),
            },
        )
    except Exception:
        logger.exception('_email_consolidated_invoice failed for account %s', account.id)
