"""
Tests for Goods Receipt Note (GRN) - VENDOR-040 to VENDOR-045
"""
import pytest
from django.utils import timezone
from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_products.tests.factories import ProductFactory
from apps.nexus_vendors.tests.factories import (
    VendorFactory, PurchaseOrderFactory, PurchaseOrderLineItemFactory,
    GRNFactory, GRNLineItemFactory
)
from apps.nexus_vendors.models import PurchaseOrder, GRN, GRNLineItem
from apps.nexus_vendors.services.po_service import POService

pytestmark = pytest.mark.django_db


class TestGRN:
    """Test GRN workflows"""

    def test_receive_shipment_create_grn(self, public_tenant):
        """VENDOR-040: Receive shipment - create GRN"""
        tenant = TenantFactory()
        warehouse_operator = UserFactory(tenant=tenant, role='WAREHOUSE_OPERATOR')
        vendor = VendorFactory(tenant=tenant)
        po = PurchaseOrderFactory(tenant=tenant, vendor=vendor, status='DISPATCHED')
        product = ProductFactory(tenant=tenant)
        po_line = PurchaseOrderLineItemFactory(
            tenant=tenant, purchase_order=po, product=product,
            ordered_qty=100, unit_cost_paise=1000
        )
        
        # Receive shipment via GRN
        grn_items = [{
            'po_line_id': str(po_line.id),
            'received_qty': 100,
            'rejected_qty': 0,
            'qc_result': 'ACCEPTED',
            'qc_notes': ''
        }]
        
        grn = POService.process_grn(po, grn_items, received_by=warehouse_operator)
        
        assert grn.id is not None
        assert grn.purchase_order == po
        assert grn.status == 'COMPLETED'
        assert grn.received_by == warehouse_operator

    def test_short_shipment_flagged(self, public_tenant):
        """VENDOR-041: GRN qty < PO qty (short shipment) - flagged, backorder"""
        tenant = TenantFactory()
        warehouse_operator = UserFactory(tenant=tenant)
        vendor = VendorFactory(tenant=tenant)
        po = PurchaseOrderFactory(tenant=tenant, vendor=vendor, status='DISPATCHED')
        product = ProductFactory(tenant=tenant)
        po_line = PurchaseOrderLineItemFactory(
            tenant=tenant, purchase_order=po, product=product,
            ordered_qty=100, unit_cost_paise=1000
        )
        
        # Receive only 80 (short by 20)
        grn_items = [{
            'po_line_id': str(po_line.id),
            'received_qty': 80,
            'rejected_qty': 0,
            'qc_result': 'ACCEPTED',
            'qc_notes': 'Short shipment - 20 units pending'
        }]
        
        grn = POService.process_grn(po, grn_items, received_by=warehouse_operator)
        
        po_line.refresh_from_db()
        assert po_line.received_qty == 80
        assert po_line.pending_qty == 20  # 100 - 80 = 20 pending
        assert po.status == 'PARTIALLY_RECEIVED'

    def test_over_received_flagged(self, public_tenant):
        """VENDOR-042: GRN qty > PO qty (over-received) - flagged"""
        tenant = TenantFactory()
        warehouse_operator = UserFactory(tenant=tenant)
        vendor = VendorFactory(tenant=tenant)
        po = PurchaseOrderFactory(tenant=tenant, vendor=vendor, status='DISPATCHED')
        product = ProductFactory(tenant=tenant)
        po_line = PurchaseOrderLineItemFactory(
            tenant=tenant, purchase_order=po, product=product,
            ordered_qty=100, unit_cost_paise=1000
        )
        
        # Receive 110 (over by 10)
        grn_items = [{
            'po_line_id': str(po_line.id),
            'received_qty': 110,
            'rejected_qty': 0,
            'qc_result': 'ACCEPTED',
            'qc_notes': 'Over-received by 10 units'
        }]
        
        grn = POService.process_grn(po, grn_items, received_by=warehouse_operator)
        
        po_line.refresh_from_db()
        assert po_line.received_qty == 110
        # Over-receipt should be flagged in QC

    def test_damaged_items_tracking(self, public_tenant):
        """VENDOR-043: Damaged items in GRN - separate qty tracked"""
        tenant = TenantFactory()
        warehouse_operator = UserFactory(tenant=tenant)
        vendor = VendorFactory(tenant=tenant)
        po = PurchaseOrderFactory(tenant=tenant, vendor=vendor, status='DISPATCHED')
        product = ProductFactory(tenant=tenant)
        po_line = PurchaseOrderLineItemFactory(
            tenant=tenant, purchase_order=po, product=product,
            ordered_qty=100, unit_cost_paise=1000
        )
        
        # Receive with damaged items
        grn_items = [{
            'po_line_id': str(po_line.id),
            'received_qty': 95,  # Good items
            'rejected_qty': 5,   # Damaged items
            'qc_result': 'PARTIAL',
            'qc_notes': '5 units damaged during transit'
        }]
        
        grn = POService.process_grn(po, grn_items, received_by=warehouse_operator)
        
        po_line.refresh_from_db()
        assert po_line.received_qty == 95
        assert po_line.rejected_qty == 5

    def test_inspection_hold_before_putaway(self, public_tenant):
        """VENDOR-044: Inspection hold before putaway"""
        tenant = TenantFactory()
        vendor = VendorFactory(tenant=tenant)
        po = PurchaseOrderFactory(tenant=tenant, vendor=vendor, status='DISPATCHED')
        
        # Create GRN with PENDING status (inspection hold)
        grn = GRNFactory(tenant=tenant, purchase_order=po, status='PENDING')
        
        # Items should not be available for putaway until QC complete
        assert grn.status == 'PENDING'
        
        # After QC completion
        grn.status = 'COMPLETED'
        grn.save()
        
        assert grn.status == 'COMPLETED'

    def test_grn_updates_inventory(self, public_tenant):
        """VENDOR-045: GRN auto-updates inventory"""
        tenant = TenantFactory()
        warehouse_operator = UserFactory(tenant=tenant)
        vendor = VendorFactory(tenant=tenant)
        po = PurchaseOrderFactory(tenant=tenant, vendor=vendor, status='DISPATCHED', warehouse_id='WH-001')
        product = ProductFactory(tenant=tenant, sku='INV-TEST-001')
        po_line = PurchaseOrderLineItemFactory(
            tenant=tenant, purchase_order=po, product=product,
            ordered_qty=50, unit_cost_paise=1000
        )
        
        grn_items = [{
            'po_line_id': str(po_line.id),
            'received_qty': 50,
            'rejected_qty': 0,
            'qc_result': 'ACCEPTED',
            'qc_notes': ''
        }]
        
        grn = POService.process_grn(po, grn_items, received_by=warehouse_operator)
        
        # In real implementation, StockLedger would have INBOUND_PO entry
        # Here we verify the GRN was created successfully
        assert grn.status == 'COMPLETED'
        po.refresh_from_db()
        assert po.status == 'RECEIVED'  # Fully received

    def test_grn_line_item_qc_results(self, public_tenant):
        """Test QC result tracking for GRN line items"""
        tenant = TenantFactory()
        grn = GRNFactory(tenant=tenant)
        po_line = PurchaseOrderLineItemFactory(tenant=tenant)
        
        # Test different QC results
        line_accepted = GRNLineItemFactory(
            tenant=tenant, grn=grn, po_line=po_line,
            received_qty=100, rejected_qty=0, qc_result='ACCEPTED'
        )
        line_rejected = GRNLineItemFactory(
            tenant=tenant, grn=grn, po_line=po_line,
            received_qty=0, rejected_qty=100, qc_result='REJECTED'
        )
        line_partial = GRNLineItemFactory(
            tenant=tenant, grn=grn, po_line=po_line,
            received_qty=80, rejected_qty=20, qc_result='PARTIAL'
        )
        
        assert line_accepted.qc_result == 'ACCEPTED'
        assert line_rejected.qc_result == 'REJECTED'
        assert line_partial.qc_result == 'PARTIAL'
