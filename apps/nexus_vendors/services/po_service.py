"""
POService — Purchase Order creation and GRN processing.
Called by: Phase 4 create_auto_po_stub (now replaced), vendor views, reorder tasks.
"""
import logging
from django.db import transaction
from django.utils import timezone

logger = logging.getLogger(__name__)


class POService:

    @classmethod
    @transaction.atomic
    def create_po(cls, tenant, vendor, line_items: list, warehouse_id: str = 'DEFAULT',
                  auto_generated: bool = False, reorder_rule_id: str = None,
                  created_by=None) -> 'PurchaseOrder':
        """
        Create a PurchaseOrder with line items.
        line_items: [{product_id, variant_id, sku, qty, unit_cost_paise, hsn_code}]
        """
        import uuid
        from apps.nexus_vendors.models import PurchaseOrder, PurchaseOrderLineItem
        from apps.nexus_products.models import Product, ProductVariant
        from apps.nexus_core.managers import set_current_tenant
        
        set_current_tenant(tenant)

        po_number = f'PO-{timezone.now().strftime("%Y%m")}-{str(uuid.uuid4())[:8].upper()}'
        po = PurchaseOrder.objects.create(
            tenant=tenant, vendor=vendor, po_number=po_number,
            warehouse_id=warehouse_id, status='DRAFT',
            auto_generated=auto_generated,
            reorder_rule_id=reorder_rule_id,
            created_by=created_by,
        )
        total = 0
        for item in line_items:
            product = Product.objects.get(id=item['product_id'], tenant=tenant)
            variant = None
            if item.get('variant_id'):
                variant = ProductVariant.objects.get(id=item['variant_id'])
            PurchaseOrderLineItem.objects.create(
                tenant=tenant, purchase_order=po, product=product, variant=variant,
                sku=item.get('sku') or product.sku,
                ordered_qty=item['qty'], unit_cost_paise=item['unit_cost_paise'],
                hsn_code=item.get('hsn_code') or product.hsn_code,
            )
            total += item['unit_cost_paise'] * item['qty']
        po.total_paise = total
        po.save(update_fields=['total_paise', 'updated_at'])
        logger.info('PO %s created for vendor %s (%d lines)', po_number, vendor.code, len(line_items))
        return po

    @classmethod
    @transaction.atomic
    def process_grn(cls, po, grn_items: list, received_by=None) -> 'GRN':
        """
        Process a Goods Receipt Note.
        grn_items: [{po_line_id, received_qty, rejected_qty, qc_result, qc_notes}]
        On completion: writes StockLedger INBOUND_PO entries for accepted qty.
        Updates PO line received_qty + PO status.
        """
        import uuid
        from apps.nexus_vendors.models import GRN, GRNLineItem, PurchaseOrderLineItem
        from apps.nexus_inventory.services.stock_service import StockService

        grn_number = f'GRN-{str(uuid.uuid4())[:8].upper()}'
        grn = GRN.objects.create(
            tenant=po.tenant, purchase_order=po, grn_number=grn_number,
            status='PENDING', received_by=received_by, received_at=timezone.now(),
        )
        total_accepted = 0
        for item_data in grn_items:
            po_line = PurchaseOrderLineItem.objects.get(
                id=item_data['po_line_id'], purchase_order=po
            )
            received = item_data.get('received_qty', 0)
            rejected = item_data.get('rejected_qty', 0)
            GRNLineItem.objects.create(
                tenant=po.tenant, grn=grn, po_line=po_line,
                received_qty=received, rejected_qty=rejected,
                qc_result=item_data.get('qc_result', 'ACCEPTED'),
                qc_notes=item_data.get('qc_notes', ''),
                unit_cost_paise=po_line.unit_cost_paise,
            )
            po_line.received_qty += received
            po_line.rejected_qty += rejected
            po_line.save(update_fields=['received_qty', 'rejected_qty', 'updated_at'])
            total_accepted += received
            # Write inbound stock to ledger
            if received > 0:
                try:
                    StockService.write_movement(
                        tenant=po.tenant, product=po_line.product,
                        variant=po_line.variant, warehouse_id=po.warehouse_id,
                        movement_type='INBOUND_PO', qty_delta=received,
                        reference_type='PO', reference_id=str(po.id),
                        notes=f'GRN {grn_number}',
                    )
                except Exception:
                    logger.exception('GRN stock write failed for line %s', po_line.id)

        grn.status = 'COMPLETED'
        grn.save(update_fields=['status', 'updated_at'])

        # Update PO status
        all_lines = po.line_items.filter(is_deleted=False)
        fully_received = all(li.received_qty >= li.ordered_qty for li in all_lines)
        po.status = 'RECEIVED' if fully_received else 'PARTIALLY_RECEIVED'
        po.received_at = timezone.now()
        po.save(update_fields=['status', 'received_at', 'updated_at'])
        logger.info('GRN %s processed: %d units accepted', grn_number, total_accepted)
        return grn
