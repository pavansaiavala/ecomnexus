"""
WMS Celery Tasks — Phase 6.

Tasks:
- plan_waves: Run every 15 minutes to consolidate orders into waves for batch picking.
- complete_grn: Complete a WMS GRN and bridge to vendor PO.
"""

import logging

from celery import shared_task
from django.utils import timezone

from apps.nexus_core.models import Tenant

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def plan_waves(self):
    """
    Run wave planner for all tenants.
    Called by Celery Beat every 15 minutes.
    """
    try:
        from apps.nexus_wms.services.wave_planner import WavePlanner

        # Iterate over all tenants
        for tenant in Tenant.objects.filter(is_active=True):
            try:
                assigned_count = WavePlanner.plan_waves_for_tenant(tenant)
                if assigned_count > 0:
                    logger.info(
                        f"WavePlanner: assigned {assigned_count} tasks to waves for tenant {tenant.name}"
                    )
            except Exception as exc:
                logger.exception(
                    f"WavePlanner failed for tenant {tenant.name}: {exc}"
                )

    except Exception as exc:
        logger.exception(f"Error in plan_waves: {exc}")
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def complete_inbound_receipt(self, tenant_id, receipt_id):
    """
    Complete a WMS Inbound Receipt and trigger vendor PO bridging.
    Called when warehouse operator completes inbound scanning.
    """
    from apps.nexus_core.managers import set_current_tenant
    from apps.nexus_wms.models import InboundReceipt
    from apps.nexus_core.models import Tenant

    try:
        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        receipt = InboundReceipt.objects.get(id=receipt_id, tenant=tenant)
        receipt.status = 'COMPLETED'
        receipt.completed_at = timezone.now()
        receipt.save(update_fields=['status', 'completed_at', 'updated_at'])

        logger.info(f"InboundReceipt {receipt_id} completed")

        # Bridge to vendor PO: update received_qty on vendor PurchaseOrderLineItem
        try:
            _bridge_wms_receipt_to_vendor_po(tenant, receipt)
        except Exception:
            logger.exception('WMS→Vendor receipt bridge failed for receipt %s', receipt_id)
            # Non-fatal: stock is already updated, don't fail the WMS task

        return {'status': 'completed', 'receipt_id': str(receipt_id)}

    except InboundReceipt.DoesNotExist:
        logger.error(f"InboundReceipt {receipt_id} not found for tenant {tenant_id}")
        return {'status': 'error', 'message': 'Receipt not found'}
    except Exception as exc:
        logger.exception(f"Error completing InboundReceipt {receipt_id}: {exc}")
        raise self.retry(exc=exc, countdown=60)


def _bridge_wms_receipt_to_vendor_po(tenant, receipt):
    """
    After a WMS Inbound Receipt is completed, update the corresponding Vendor PurchaseOrder
    received quantities.

    Matching strategy:
    1. Look for VendorGRN with wms_receipt_id reference (if set)
    2. Fall back to matching by purchase_order_id stored in receipt.purchase_order_id
    """
    from apps.nexus_vendors.models import GRN as VendorGRN, GRNLineItem as VendorGRNLineItem
    from apps.nexus_vendors.services.po_service import POService

    # Try to find the linked vendor PO via source_reference
    po_id = getattr(receipt, 'purchase_order_id', None) or \
            (receipt.source_reference_json or {}).get('vendor_po_id')

    if not po_id:
        logger.debug('InboundReceipt %s has no vendor_po_id link — skipping bridge', receipt.id)
        return

    # Find or create corresponding Vendor GRN
    vendor_grn, created = VendorGRN.objects.get_or_create(
        tenant=tenant,
        wms_grn_id=str(receipt.id),
        defaults={
            'purchase_order_id': po_id,
            'received_at':       receipt.completed_at or timezone.now(),
            'status':            'COMPLETED',
            'notes':             f'Auto-created from WMS InboundReceipt {receipt.id}',
        }
    )

    if not created:
        return  # Already bridged

    # Copy line items
    from apps.nexus_wms.models import InboundReceiptLineItem
    for wms_line in InboundReceiptLineItem.objects.filter(receipt=receipt, is_deleted=False):
        VendorGRNLineItem.objects.create(
            tenant=tenant,
            grn=vendor_grn,
            product_id=wms_line.product_id,
            ordered_qty=0,       # Unknown at this point
            received_qty=wms_line.accepted_qty or wms_line.received_qty or 0,
            rejected_qty=wms_line.rejected_qty or 0,
            qc_result='PASS' if (wms_line.rejected_qty or 0) == 0 else 'PARTIAL',
        )

    # Trigger 3-way match check if invoice exists
    from apps.nexus_vendors.models import VendorInvoice
    invoices = VendorInvoice.objects.filter(
        tenant=tenant, purchase_order_id=po_id,
        match_status__in=['PENDING', 'PENDING_GRN'],
    )
    for invoice in invoices:
        from apps.nexus_vendors.services.po_service import POService
        POService.match_vendor_invoice(tenant, invoice)

    logger.info('InboundReceipt %s bridged to Vendor PO %s (%d invoices matched)', receipt.id, po_id, invoices.count())
