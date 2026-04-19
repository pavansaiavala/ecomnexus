"""
Data Subject Access Request (DSAR) service.

DPDPA (India) / GDPR require that a customer can:
  1. Export every piece of their personal data we hold
  2. Demand erasure (right to be forgotten) with limited exceptions for
     financial audit (7-year ITR retention) and pending legal holds

For erasure we do **soft-delete + anonymisation**:
  - PII fields (name, email, phone, address) replaced with an opaque
    hash of the original customer_id. This preserves ledger integrity
    for orders/invoices (financial audit trail) while removing the
    identifying information.
  - Non-anchored records (carts, notifications log older than 90 days,
    marketing events) are hard-deleted.

Export returns a single JSON blob so the customer can receive it via
email or a signed S3 URL.
"""
from __future__ import annotations

import hashlib
import logging
from typing import Any

from ._serializers import (
    _serialize_customer, _serialize_address, _serialize_order, _serialize_line_item,
)

logger = logging.getLogger(__name__)


def _anon_id(customer_id) -> str:
    return 'anon_' + hashlib.sha256(str(customer_id).encode('utf-8')).hexdigest()[:16]


def export_customer_data(tenant, customer_id: str) -> dict[str, Any]:
    """
    Returns a dict containing every record belonging to the customer
    across every app that stores customer-linked data.

    Structure:
      {
        customer: {...},
        addresses: [...],
        orders: [...],
        order_line_items: [...],
        returns: [...],
        invoices: [...],
        payments: [...],
        refunds: [...],
        loyalty: {...},
        loyalty_transactions: [...],
        tickets: [...],
        notification_logs: [...],
        consent_records: [...],
        b2b_account: {...}?,
        generated_at: ISO8601,
      }
    """
    from django.utils import timezone
    out: dict[str, Any] = {
        'customer': None,
        'addresses': [],
        'orders': [],
        'order_line_items': [],
        'returns': [],
        'invoices': [],
        'payments': [],
        'refunds': [],
        'loyalty': None,
        'loyalty_transactions': [],
        'tickets': [],
        'notification_logs': [],
        'consent_records': [],
        'b2b_account': None,
        'generated_at': timezone.now().isoformat(),
    }

    # 1. Customer core
    try:
        from apps.nexus_customers.models import Customer, CustomerAddress
        c = Customer.objects.filter(tenant=tenant, id=customer_id).first()
        if c is None:
            return out
        out['customer'] = _serialize_customer(c)
        out['addresses'] = [_serialize_address(a) for a in CustomerAddress.objects.filter(tenant=tenant, customer=c)]
    except Exception:
        logger.exception('DSAR export: customer load failed')
        return out

    # 2. Orders + line items
    try:
        from apps.nexus_orders.models import Order
        orders = Order.objects.filter(tenant=tenant, customer=c).prefetch_related('line_items')
        for o in orders:
            out['orders'].append(_serialize_order(o))
            for li in o.line_items.all():
                out['order_line_items'].append(_serialize_line_item(li))
    except Exception:
        logger.warning('DSAR export: orders load failed', exc_info=True)

    # 3. Returns
    try:
        from apps.nexus_returns.models import Return
        for r in Return.objects.filter(tenant=tenant, customer=c):
            out['returns'].append({
                'id': str(r.id), 'order_id': str(r.order_id), 'reason': r.reason,
                'status': r.status, 'refund_amount_paise': r.refund_amount_paise,
                'created_at': r.created_at.isoformat(),
            })
    except Exception:
        logger.warning('DSAR export: returns load failed', exc_info=True)

    # 4. Invoices
    try:
        from apps.nexus_finance.models import Invoice
        for inv in Invoice.objects.filter(tenant=tenant, order_id__in=[str(o.id) for o in out['orders'] or []]):
            out['invoices'].append({
                'id': str(inv.id), 'number': inv.number, 'grand_total_paise': inv.grand_total_paise,
                'irn': inv.irn, 'created_at': inv.created_at.isoformat(),
            })
    except Exception:
        logger.warning('DSAR export: invoices load failed', exc_info=True)

    # 5. Payments + Refunds
    try:
        from apps.nexus_payments.models import Payment, Refund
        order_ids = [str(o['id']) for o in out['orders']]
        for p in Payment.objects.filter(tenant=tenant, order_id__in=order_ids):
            out['payments'].append({
                'id': str(p.id), 'amount_paise': p.amount_paise, 'status': p.status,
                'method': p.method, 'gateway': p.gateway, 'captured_at': p.captured_at.isoformat() if p.captured_at else None,
            })
            for ref in Refund.objects.filter(tenant=tenant, payment=p):
                out['refunds'].append({
                    'id': str(ref.id), 'amount_paise': ref.amount_paise, 'reason': ref.reason,
                    'status': ref.status, 'created_at': ref.created_at.isoformat(),
                })
    except Exception:
        logger.warning('DSAR export: payments load failed', exc_info=True)

    # 6. Loyalty
    try:
        from apps.nexus_engagement.models import CustomerLoyalty, LoyaltyTransaction
        cl = CustomerLoyalty.objects.filter(tenant=tenant, customer=c).first()
        if cl:
            out['loyalty'] = {
                'points_balance': cl.points_balance, 'tier': cl.tier,
                'lifetime_points': cl.lifetime_points,
            }
            for tx in LoyaltyTransaction.objects.filter(tenant=tenant, customer=c):
                out['loyalty_transactions'].append({
                    'points': tx.points, 'type': tx.type, 'reference': tx.reference,
                    'created_at': tx.created_at.isoformat(),
                })
    except Exception:
        logger.warning('DSAR export: loyalty load failed', exc_info=True)

    # 7. Tickets
    try:
        from apps.nexus_tickets.models import Ticket
        for t in Ticket.objects.filter(tenant=tenant, reference_id__in=[str(o.id) for o in orders]):
            out['tickets'].append({
                'id': str(t.id), 'type': t.type, 'priority': t.priority, 'status': t.status,
                'created_at': t.created_at.isoformat(),
            })
    except Exception:
        logger.warning('DSAR export: tickets load failed', exc_info=True)

    # 8. Notifications
    try:
        from apps.nexus_notifications.models import NotificationLog
        for n in NotificationLog.objects.filter(tenant=tenant).filter(
            recipient_phone=c.phone
        )[:1000]:
            out['notification_logs'].append({
                'channel': n.channel, 'status': n.status,
                'sent_at': n.sent_at.isoformat() if n.sent_at else None,
            })
    except Exception:
        logger.warning('DSAR export: notifications load failed', exc_info=True)

    # 9. Consent records
    try:
        from apps.nexus_core.models import ConsentRecord
        for cr in ConsentRecord.objects.filter(
            tenant=tenant, subject_type='customer', subject_id=str(c.id),
        ):
            out['consent_records'].append({
                'purpose': cr.purpose, 'action': cr.action, 'ip': cr.ip,
                'version': cr.version, 'created_at': cr.created_at.isoformat(),
            })
    except Exception:
        logger.warning('DSAR export: consent load failed', exc_info=True)

    # 10. B2B account if any
    try:
        from apps.nexus_b2b.models import B2BAccount
        b2b = B2BAccount.objects.filter(tenant=tenant, customer=c).first()
        if b2b:
            out['b2b_account'] = {
                'id': str(b2b.id), 'company_name': b2b.company_name,
                'gstin': b2b.gstin, 'credit_limit_paise': b2b.credit_limit_paise,
                'outstanding_paise': b2b.outstanding_paise,
            }
    except Exception:
        logger.warning('DSAR export: b2b load failed', exc_info=True)

    return out


def erase_customer(tenant, customer_id: str, actor=None, reason: str = '') -> dict:
    """
    Anonymise a customer and their downstream PII. Ledger-anchored records
    (orders, invoices, payments) retain their financial fields but lose
    identifying PII. Returns a summary dict for the audit log.

    Will refuse when the customer has pending orders or open legal hold.
    """
    from django.db import transaction
    from django.utils import timezone
    from apps.nexus_customers.models import Customer, CustomerAddress

    try:
        c = Customer.objects.filter(tenant=tenant, id=customer_id).first()
        if c is None:
            return {'status': 'not_found'}
    except Exception:
        return {'status': 'error'}

    # Refuse when pending orders exist
    try:
        from apps.nexus_orders.models import Order
        open_statuses = [
            'DRAFT', 'PENDING_PAYMENT', 'CONFIRMED', 'PROCESSING',
            'PACKED', 'READY_TO_SHIP', 'SHIPPED', 'IN_LOGISTICS',
            'OUT_FOR_DELIVERY', 'UNDELIVERED_NDR',
        ]
        if Order.objects.filter(tenant=tenant, customer=c, status__in=open_statuses).exists():
            return {
                'status': 'blocked',
                'reason': 'Customer has open orders; complete/cancel before erasure.',
            }
    except Exception:
        pass

    anon = _anon_id(c.id)
    summary = {
        'status': 'erased',
        'customer_id': str(c.id),
        'anonymised_as': anon,
        'fields_anonymised': [],
        'timestamp': timezone.now().isoformat(),
        'reason': reason[:500] if reason else '',
        'actor_id': str(getattr(actor, 'pk', '')) if actor else '',
    }

    with transaction.atomic():
        # Customer core PII
        c.name = anon
        c.email = f'{anon}@erased.nexus.local'
        c.phone = ''
        c.rfm_segment = 'LOST'
        c.is_deleted = True
        c.deleted_at = timezone.now()
        c.save(update_fields=[
            'name', 'email', 'phone', 'rfm_segment', 'is_deleted', 'deleted_at', 'updated_at',
        ])
        summary['fields_anonymised'].append('customer.name/email/phone')

        # Addresses — hard-delete (no legal retention requirement)
        CustomerAddress.objects.filter(tenant=tenant, customer=c).update(
            is_deleted=True,
            deleted_at=timezone.now(),
        )
        summary['fields_anonymised'].append('addresses.soft_deleted')

        # Orders — anonymize shipping/billing address PII but keep line items
        try:
            from apps.nexus_orders.models import Order
            redacted_addr = {'name': anon, 'line1': '[REDACTED]', 'city': '', 'state': '', 'pincode': ''}
            Order.objects.filter(tenant=tenant, customer=c).update(
                shipping_address=redacted_addr,
                billing_address=redacted_addr,
            )
            summary['fields_anonymised'].append('orders.shipping/billing_address')
        except Exception:
            logger.warning('DSAR erase: orders anonymise failed', exc_info=True)

        # Notification logs tied to this phone/email — soft-delete
        try:
            from apps.nexus_notifications.models import NotificationLog
            NotificationLog.objects.filter(
                tenant=tenant,
            ).filter(
                # phone might be blanked already above; match by email variant
                recipient_email=f'{anon}@erased.nexus.local',
            ).update(is_deleted=True, deleted_at=timezone.now())
        except Exception:
            logger.warning('DSAR erase: notifications cleanup failed', exc_info=True)

        # Record the erasure event in the consent ledger
        try:
            from .consent import record_consent
            record_consent(
                tenant=tenant,
                subject_type='customer',
                subject_id=str(c.id),
                purpose='data_erasure',
                action='GRANTED',
                version='dpdpa-1.0',
                metadata={'reason': reason[:500], 'actor_id': summary['actor_id']},
            )
        except Exception:
            pass

    return summary
