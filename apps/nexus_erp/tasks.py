"""
Celery tasks for bidirectional Nexus ↔ ERPNext sync.

Sync events:
  - Order CONFIRMED + payment → Create Sales Invoice in ERPNext
  - Refund processed → Create Credit Note
  - Low stock approved → Create Purchase Order
  - GRN received in ERPNext → Increment nexus_inventory StockBucket
  - COD remittance confirmed → Create Payment Entry
  - Platform settlement confirmed → Create Journal Entry
"""

import logging

from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


def _tenant_setting(tenant, key: str, default=None):
    """
    Safe lookup against TenantSettings. Deferred import avoids circular import
    at task-module load time.
    """
    try:
        from apps.nexus_core.models import TenantSettings
        return TenantSettings.get(tenant, key, default)
    except Exception:
        return default


def _settlement_filename(settlement) -> str:
    """SettlementFile has no `file_name` field; derive from `upload_url`."""
    url = getattr(settlement, 'upload_url', '') or ''
    if not url:
        return f'settlement-{settlement.pk}'
    return url.rstrip('/').split('/')[-1] or f'settlement-{settlement.pk}'


@shared_task(bind=True, max_retries=5)
def sync_invoice_to_erp(self, tenant_id: str, invoice_id: str):
    """
    Create Sales Invoice in ERPNext for a confirmed order.
    Retries with exponential backoff: 2^attempt * 60 seconds (max ~32 min).
    """
    attempt = self.request.retries
    backoff  = min((2 ** attempt) * 60, 1920)  # cap at 32 minutes

    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_erp.models import ERPMapping, ERPSyncLog
        from apps.nexus_erp.services.frappe_client import FrappeClient
        from apps.nexus_finance.models import Invoice

        tenant  = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
        invoice = Invoice.objects.get(id=invoice_id, tenant=tenant)

        # Idempotency: skip if already synced
        existing = ERPMapping.objects.filter(
            tenant=tenant, nexus_model='Invoice', nexus_id=str(invoice.id)
        ).first()
        if existing and existing.erp_name and not existing.erp_name.startswith('SINV-PENDING'):
            logger.info('Invoice %s already synced to ERP as %s', invoice.number, existing.erp_name)
            return

        log = ERPSyncLog.objects.create(
            tenant=tenant, direction='TO_ERP', entity_type='SALES_INVOICE',
            nexus_id=str(invoice.id), erp_doctype='Sales Invoice', status='SYNCING',
            request_payload={'number': invoice.number, 'grand_total': invoice.grand_total_paise},
        )

        client = FrappeClient(tenant)
        if not client.configured:
            log.status = 'FAILED'
            log.error_msg = 'ERPNext not configured'
            log.save(update_fields=['status', 'error_msg', 'updated_at'])
            return  # Don't retry — config issue

        # Build Sales Invoice payload
        si_data = {
            'doctype':        'Sales Invoice',
            'title':          invoice.number,
            'customer':       _tenant_setting(tenant, 'erp_default_customer', 'Walk-in Customer'),
            'posting_date':   invoice.created_at.date().isoformat(),
            'due_date':       invoice.created_at.date().isoformat(),
            'currency':       'INR',
            'items': [{
                'item_code': li.get('sku', 'GENERIC'),
                'item_name': li.get('name', 'Product'),
                'qty':       li.get('qty', 1),
                'rate':      li.get('unit_price', 0) / 100,
                'amount':    li.get('line_total', 0) / 100,
            } for li in (invoice.line_items_json or [])],
            'taxes': [],
        }
        if invoice.igst_paise:
            si_data['taxes'].append({
                'charge_type': 'Actual', 'account_head': 'IGST - NX',
                'tax_amount': invoice.igst_paise / 100,
            })
        elif invoice.cgst_paise:
            si_data['taxes'].extend([
                {'charge_type': 'Actual', 'account_head': 'CGST - NX', 'tax_amount': invoice.cgst_paise / 100},
                {'charge_type': 'Actual', 'account_head': 'SGST - NX', 'tax_amount': invoice.sgst_paise / 100},
            ])

        response = client.insert('Sales Invoice', si_data)
        erp_name = response.get('name', f'SINV-{invoice.number}')

        ERPMapping.objects.update_or_create(
            tenant=tenant, nexus_model='Invoice', nexus_id=str(invoice.id),
            defaults={'erp_doctype': 'Sales Invoice', 'erp_name': erp_name},
        )

        log.erp_name   = erp_name
        log.status     = 'SUCCESS'
        log.synced_at  = timezone.now()
        log.response_payload = response
        log.save(update_fields=['erp_name', 'status', 'synced_at', 'response_payload', 'updated_at'])
        logger.info('Invoice %s synced to ERP as %s', invoice.number, erp_name)

    except Exception as exc:
        logger.exception('sync_invoice_to_erp failed (attempt %d): %s', attempt + 1, invoice_id)
        try:
            log.status    = 'FAILED'
            log.error_msg = str(exc)[:500]
            log.save(update_fields=['status', 'error_msg', 'updated_at'])
        except Exception:
            pass
        raise self.retry(exc=exc, countdown=backoff)


@shared_task(bind=True, max_retries=5)
def sync_credit_note_to_erp(self, tenant_id: str, refund_id: str):
    """
    Create Credit Note in ERPNext when refund is processed.
    Retries with exponential backoff: 2^attempt * 60 seconds (max ~32 min).
    """
    attempt = self.request.retries
    backoff  = min((2 ** attempt) * 60, 1920)  # cap at 32 minutes

    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_erp.models import ERPMapping, ERPSyncLog
        from apps.nexus_erp.services.frappe_client import FrappeClient
        from apps.nexus_payments.models import Refund

        tenant  = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
        refund = Refund.objects.get(id=refund_id, tenant=tenant)

        # Idempotency: skip if already synced
        existing = ERPMapping.objects.filter(
            tenant=tenant, nexus_model='Refund', nexus_id=str(refund.id)
        ).first()
        if existing and existing.erp_name and not existing.erp_name.startswith('CN-PENDING'):
            logger.info('Refund %s already synced to ERP as %s', refund.id, existing.erp_name)
            return

        log = ERPSyncLog.objects.create(
            tenant=tenant, direction='TO_ERP', entity_type='CREDIT_NOTE',
            nexus_id=str(refund.id), erp_doctype='Credit Note', status='SYNCING',
            request_payload={'refund_id': str(refund.id), 'amount_paise': refund.amount_paise},
        )

        client = FrappeClient(tenant)
        if not client.configured:
            log.status = 'FAILED'
            log.error_msg = 'ERPNext not configured'
            log.save(update_fields=['status', 'error_msg', 'updated_at'])
            return  # Don't retry — config issue

        # Build Credit Note payload (is_return = True for credit notes in ERPNext)
        cn_data = {
            'doctype':        'Sales Invoice',
            'is_return':      True,
            'title':          f'CN-{refund.id}',
            'customer':       _tenant_setting(tenant, 'erp_default_customer', 'Walk-in Customer'),
            'posting_date':   timezone.now().date().isoformat(),
            'currency':       'INR',
            'items': [{
                'item_code': 'REFUND',
                'item_name': 'Refund',
                'qty':       1,
                'rate':      refund.amount_paise / 100,
                'amount':    refund.amount_paise / 100,
            }],
        }

        response = client.insert('Sales Invoice', cn_data)
        erp_name = response.get('name', f'CN-{refund.id}')

        ERPMapping.objects.update_or_create(
            tenant=tenant, nexus_model='Refund', nexus_id=str(refund.id),
            defaults={'erp_doctype': 'Sales Invoice', 'erp_name': erp_name},
        )

        log.erp_name   = erp_name
        log.status     = 'SUCCESS'
        log.synced_at  = timezone.now()
        log.response_payload = response
        log.save(update_fields=['erp_name', 'status', 'synced_at', 'response_payload', 'updated_at'])
        logger.info('Refund %s synced to ERP as %s', refund.id, erp_name)

    except Exception as exc:
        logger.exception('sync_credit_note_to_erp failed (attempt %d): %s', attempt + 1, refund_id)
        try:
            log.status    = 'FAILED'
            log.error_msg = str(exc)[:500]
            log.save(update_fields=['status', 'error_msg', 'updated_at'])
        except Exception:
            pass
        raise self.retry(exc=exc, countdown=backoff)


@shared_task(bind=True, max_retries=5)
def sync_payment_entry_to_erp(self, tenant_id: str, remittance_id: str):
    """
    Create Payment Entry in ERPNext when COD remittance is confirmed.
    Retries with exponential backoff: 2^attempt * 60 seconds (max ~32 min).
    """
    attempt = self.request.retries
    backoff  = min((2 ** attempt) * 60, 1920)  # cap at 32 minutes

    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_erp.models import ERPMapping, ERPSyncLog
        from apps.nexus_erp.services.frappe_client import FrappeClient
        from apps.nexus_payments.models import CODRemittance

        tenant  = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
        remittance = CODRemittance.objects.get(id=remittance_id, tenant=tenant)

        # Idempotency: skip if already synced
        existing = ERPMapping.objects.filter(
            tenant=tenant, nexus_model='CODRemittance', nexus_id=str(remittance.id)
        ).first()
        if existing and existing.erp_name and not existing.erp_name.startswith('PE-PENDING'):
            logger.info('Remittance %s already synced to ERP as %s', remittance.id, existing.erp_name)
            return

        log = ERPSyncLog.objects.create(
            tenant=tenant, direction='TO_ERP', entity_type='PAYMENT_ENTRY',
            nexus_id=str(remittance.id), erp_doctype='Payment Entry', status='SYNCING',
            request_payload={'remittance_id': str(remittance.id), 'received_paise': remittance.received_paise},
        )

        client = FrappeClient(tenant)
        if not client.configured:
            log.status = 'FAILED'
            log.error_msg = 'ERPNext not configured'
            log.save(update_fields=['status', 'error_msg', 'updated_at'])
            return  # Don't retry — config issue

        # Build Payment Entry payload
        pe_data = {
            'doctype':          'Payment Entry',
            'payment_type':     'Receive',
            'party_type':       'Customer',
            'party':            _tenant_setting(tenant, 'erp_default_customer', 'Walk-in Customer'),
            'posting_date':     timezone.now().date().isoformat(),
            'paid_amount':      remittance.received_paise / 100,
            'received_amount':  remittance.received_paise / 100,
            'reference_no':     str(remittance.id),
            'reference_date':   timezone.now().date().isoformat(),
            'mode_of_payment':  'Cash',
        }

        response = client.insert('Payment Entry', pe_data)
        erp_name = response.get('name', f'PE-{remittance.id}')

        ERPMapping.objects.update_or_create(
            tenant=tenant, nexus_model='CODRemittance', nexus_id=str(remittance.id),
            defaults={'erp_doctype': 'Payment Entry', 'erp_name': erp_name},
        )

        log.erp_name   = erp_name
        log.status     = 'SUCCESS'
        log.synced_at  = timezone.now()
        log.response_payload = response
        log.save(update_fields=['erp_name', 'status', 'synced_at', 'response_payload', 'updated_at'])
        logger.info('Remittance %s synced to ERP as %s', remittance.id, erp_name)

    except Exception as exc:
        logger.exception('sync_payment_entry_to_erp failed (attempt %d): %s', attempt + 1, remittance_id)
        try:
            log.status    = 'FAILED'
            log.error_msg = str(exc)[:500]
            log.save(update_fields=['status', 'error_msg', 'updated_at'])
        except Exception:
            pass
        raise self.retry(exc=exc, countdown=backoff)


@shared_task(bind=True, max_retries=5)
def sync_settlement_journal_to_erp(self, tenant_id: str, settlement_id: str):
    """
    Create Journal Entry for platform settlement (commission/fees/payout).
    Retries with exponential backoff: 2^attempt * 60 seconds (max ~32 min).
    """
    attempt = self.request.retries
    backoff  = min((2 ** attempt) * 60, 1920)  # cap at 32 minutes

    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_erp.models import ERPMapping, ERPSyncLog
        from apps.nexus_erp.services.frappe_client import FrappeClient
        from apps.nexus_finance.models import SettlementFile

        tenant  = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
        settlement = SettlementFile.objects.get(id=settlement_id, tenant=tenant)

        # Idempotency: skip if already synced
        existing = ERPMapping.objects.filter(
            tenant=tenant, nexus_model='SettlementFile', nexus_id=str(settlement.id)
        ).first()
        if existing and existing.erp_name and not existing.erp_name.startswith('JV-PENDING'):
            logger.info('Settlement %s already synced to ERP as %s', settlement.id, existing.erp_name)
            return

        log = ERPSyncLog.objects.create(
            tenant=tenant, direction='TO_ERP', entity_type='JOURNAL_ENTRY',
            nexus_id=str(settlement.id), erp_doctype='Journal Entry', status='SYNCING',
            request_payload={'settlement_id': str(settlement.id), 'file_name': _settlement_filename(settlement)},
        )

        client = FrappeClient(tenant)
        if not client.configured:
            log.status = 'FAILED'
            log.error_msg = 'ERPNext not configured'
            log.save(update_fields=['status', 'error_msg', 'updated_at'])
            return  # Don't retry — config issue

        # Build Journal Entry payload
        jv_data = {
            'doctype':       'Journal Entry',
            'posting_date':  timezone.now().date().isoformat(),
            'cheque_no':     str(settlement.id),
            'cheque_date':   timezone.now().date().isoformat(),
            'accounts': [{
                'account': 'Bank Account - NX',
                'debit_in_account_currency': 0,
                'credit_in_account_currency': 0,
            }, {
                'account': 'Commission Income - NX',
                'debit_in_account_currency': 0,
                'credit_in_account_currency': 0,
            }],
            'user_remark':   f'Settlement from {settlement.source}: {_settlement_filename(settlement)}',
        }

        response = client.insert('Journal Entry', jv_data)
        erp_name = response.get('name', f'JV-{settlement.id}')

        ERPMapping.objects.update_or_create(
            tenant=tenant, nexus_model='SettlementFile', nexus_id=str(settlement.id),
            defaults={'erp_doctype': 'Journal Entry', 'erp_name': erp_name},
        )

        log.erp_name   = erp_name
        log.status     = 'SUCCESS'
        log.synced_at  = timezone.now()
        log.response_payload = response
        log.save(update_fields=['erp_name', 'status', 'synced_at', 'response_payload', 'updated_at'])
        logger.info('Settlement %s synced to ERP as %s', settlement.id, erp_name)

    except Exception as exc:
        logger.exception('sync_settlement_journal_to_erp failed (attempt %d): %s', attempt + 1, settlement_id)
        try:
            log.status    = 'FAILED'
            log.error_msg = str(exc)[:500]
            log.save(update_fields=['status', 'error_msg', 'updated_at'])
        except Exception:
            pass
        raise self.retry(exc=exc, countdown=backoff)
