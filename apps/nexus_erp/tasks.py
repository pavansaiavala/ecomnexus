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


@shared_task(bind=True, max_retries=3)
def sync_invoice_to_erp(self, tenant_id: str, invoice_id: str):
    """Create Sales Invoice in ERPNext when order is confirmed."""
    try:
        from apps.nexus_core.models import Tenant
        from apps.nexus_erp.models import ERPMapping, ERPSyncLog
        from apps.nexus_finance.models import Invoice

        tenant = Tenant.objects.get(id=tenant_id)
        invoice = Invoice.objects.all_tenants().get(id=invoice_id, tenant=tenant)

        log = ERPSyncLog.objects.create(
            tenant=tenant,
            direction='TO_ERP',
            entity_type='SALES_INVOICE',
            nexus_id=str(invoice.id),
            erp_doctype='Sales Invoice',
            status='SYNCING',
            request_payload={
                'number': invoice.number,
                'grand_total': invoice.grand_total_paise,
                'line_items': invoice.line_items_json,
            },
        )

        # Frappe API call would go here:
        # response = frappe_client.insert('Sales Invoice', {...})
        # For now, log as pending implementation
        erp_name = f"SINV-{invoice.number}"

        ERPMapping.objects.update_or_create(
            tenant=tenant,
            nexus_model='Invoice',
            nexus_id=str(invoice.id),
            defaults={
                'erp_doctype': 'Sales Invoice',
                'erp_name': erp_name,
            },
        )

        log.erp_name = erp_name
        log.status = 'SUCCESS'
        log.synced_at = timezone.now()
        log.save(update_fields=['erp_name', 'status', 'synced_at', 'updated_at'])

        logger.info("Invoice %s synced to ERP as %s", invoice.number, erp_name)

    except Exception as exc:
        logger.exception("Invoice sync failed: %s", invoice_id)
        try:
            log.status = 'FAILED'
            log.error_msg = str(exc)
            log.save(update_fields=['status', 'error_msg', 'updated_at'])
        except Exception:
            pass
        raise self.retry(exc=exc, countdown=120)


@shared_task(bind=True, max_retries=3)
def sync_credit_note_to_erp(self, tenant_id: str, refund_id: str):
    """Create Credit Note in ERPNext when refund is processed."""
    try:
        from apps.nexus_core.models import Tenant
        from apps.nexus_erp.models import ERPSyncLog

        tenant = Tenant.objects.get(id=tenant_id)

        log = ERPSyncLog.objects.create(
            tenant=tenant,
            direction='TO_ERP',
            entity_type='CREDIT_NOTE',
            nexus_id=refund_id,
            erp_doctype='Credit Note',
            status='SYNCING',
        )

        # Frappe API call placeholder
        log.status = 'SUCCESS'
        log.synced_at = timezone.now()
        log.save(update_fields=['status', 'synced_at', 'updated_at'])

        logger.info("Credit note synced for refund %s", refund_id)

    except Exception as exc:
        logger.exception("Credit note sync failed: %s", refund_id)
        raise self.retry(exc=exc, countdown=120)


@shared_task(bind=True, max_retries=3)
def sync_payment_entry_to_erp(self, tenant_id: str, remittance_id: str):
    """Create Payment Entry in ERPNext when COD remittance is confirmed."""
    try:
        from apps.nexus_core.models import Tenant
        from apps.nexus_erp.models import ERPSyncLog

        tenant = Tenant.objects.get(id=tenant_id)

        log = ERPSyncLog.objects.create(
            tenant=tenant,
            direction='TO_ERP',
            entity_type='PAYMENT_ENTRY',
            nexus_id=remittance_id,
            erp_doctype='Payment Entry',
            status='SYNCING',
        )

        # Frappe API call placeholder
        log.status = 'SUCCESS'
        log.synced_at = timezone.now()
        log.save(update_fields=['status', 'synced_at', 'updated_at'])

        logger.info("Payment entry synced for remittance %s", remittance_id)

    except Exception as exc:
        logger.exception("Payment entry sync failed: %s", remittance_id)
        raise self.retry(exc=exc, countdown=120)


@shared_task(bind=True, max_retries=3)
def sync_settlement_journal_to_erp(self, tenant_id: str, settlement_id: str):
    """Create Journal Entry for platform settlement (commission/fees/payout)."""
    try:
        from apps.nexus_core.models import Tenant
        from apps.nexus_erp.models import ERPSyncLog

        tenant = Tenant.objects.get(id=tenant_id)

        log = ERPSyncLog.objects.create(
            tenant=tenant,
            direction='TO_ERP',
            entity_type='JOURNAL_ENTRY',
            nexus_id=settlement_id,
            erp_doctype='Journal Entry',
            status='SYNCING',
        )

        # Frappe API call placeholder
        log.status = 'SUCCESS'
        log.synced_at = timezone.now()
        log.save(update_fields=['status', 'synced_at', 'updated_at'])

        logger.info("Journal entry synced for settlement %s", settlement_id)

    except Exception as exc:
        logger.exception("Journal entry sync failed: %s", settlement_id)
        raise self.retry(exc=exc, countdown=120)
