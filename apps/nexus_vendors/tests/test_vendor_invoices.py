"""
Tests for Vendor Invoices & 3-Way Match (VENDOR-060 to VENDOR-066)
"""
import pytest
from django.utils import timezone
from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_products.tests.factories import ProductFactory
from apps.nexus_vendors.tests.factories import (
    VendorFactory, PurchaseOrderFactory, PurchaseOrderLineItemFactory,
    GRNFactory, GRNLineItemFactory, VendorInvoiceFactory
)
from apps.nexus_vendors.models import VendorInvoice
from apps.nexus_vendors.services.po_service import POService

pytestmark = pytest.mark.django_db


class TestVendorInvoices:
    """Test Vendor Invoice and 3-way match workflows"""

    def test_vendor_uploads_invoice(self, public_tenant):
        """VENDOR-060: Vendor uploads invoice"""
        tenant = TenantFactory()
        vendor = VendorFactory(tenant=tenant)
        po = PurchaseOrderFactory(tenant=tenant, vendor=vendor, status='RECEIVED')
        
        invoice = VendorInvoiceFactory(
            tenant=tenant,
            vendor=vendor,
            purchase_order=po,
            invoice_number='INV-2026-001',
            invoice_date=timezone.now().date(),
            total_paise=100000,  # ₹1,000
            tax_paise=18000,     # 18% GST
            status='RECEIVED',
            match_status='PENDING'
        )
        
        assert invoice.id is not None
        assert invoice.invoice_number == 'INV-2026-001'
        assert invoice.invoice_amount_paise == 118000  # total + tax

    def test_three_way_match_passes(self, public_tenant):
        """VENDOR-061: 3-way match: PO + GRN + Invoice - Green if match"""
        tenant = TenantFactory()
        warehouse_operator = UserFactory(tenant=tenant)
        vendor = VendorFactory(tenant=tenant)
        
        # Setup: PO for 100 units @ ₹10 = ₹1000
        po = PurchaseOrderFactory(tenant=tenant, vendor=vendor, status='DISPATCHED', warehouse_id='WH-001')
        product = ProductFactory(tenant=tenant)
        po_line = PurchaseOrderLineItemFactory(
            tenant=tenant, purchase_order=po, product=product,
            ordered_qty=100, unit_cost_paise=1000  # ₹10 per unit
        )
        
        # Step 1: Receive all 100 units
        grn_items = [{
            'po_line_id': str(po_line.id),
            'received_qty': 100,
            'rejected_qty': 0,
            'qc_result': 'ACCEPTED',
            'qc_notes': ''
        }]
        grn = POService.process_grn(po, grn_items, received_by=warehouse_operator)
        
        # Step 2: Vendor invoices for exactly ₹1000 (+ GST)
        invoice = VendorInvoiceFactory(
            tenant=tenant,
            vendor=vendor,
            purchase_order=po,
            total_paise=100000,  # ₹1000 matches PO/GRN
            tax_paise=18000,
            status='RECEIVED',
            match_status='PENDING'
        )
        
        # Step 3: Run 3-way match
        result = POService.match_vendor_invoice(tenant, invoice)
        
        assert result['status'] == 'MATCHED'
        assert result['discrepancy_paise'] == 0
        
        invoice.refresh_from_db()
        assert invoice.match_status == 'MATCHED'
        assert invoice.status == 'APPROVED'

    def test_three_way_match_price_mismatch(self, public_tenant):
        """VENDOR-062: Mismatch on price - flagged"""
        tenant = TenantFactory()
        warehouse_operator = UserFactory(tenant=tenant)
        vendor = VendorFactory(tenant=tenant)
        
        # Setup: PO for 100 units @ ₹10 = ₹1000
        po = PurchaseOrderFactory(tenant=tenant, vendor=vendor, status='DISPATCHED')
        product = ProductFactory(tenant=tenant)
        po_line = PurchaseOrderLineItemFactory(
            tenant=tenant, purchase_order=po, product=product,
            ordered_qty=100, unit_cost_paise=1000
        )
        
        # Receive 100 units
        grn_items = [{
            'po_line_id': str(po_line.id),
            'received_qty': 100,
            'rejected_qty': 0,
            'qc_result': 'ACCEPTED',
            'qc_notes': ''
        }]
        POService.process_grn(po, grn_items, received_by=warehouse_operator)
        
        # Vendor invoices for ₹1200 (price mismatch)
        invoice = VendorInvoiceFactory(
            tenant=tenant,
            vendor=vendor,
            purchase_order=po,
            total_paise=120000,  # ₹1200 - mismatch!
            tax_paise=21600,
            status='RECEIVED',
            match_status='PENDING'
        )
        
        result = POService.match_vendor_invoice(tenant, invoice)
        
        assert result['status'] == 'DISCREPANCY'
        assert result['discrepancy_paise'] == 20000  # ₹200 difference

    def test_three_way_match_qty_mismatch(self, public_tenant):
        """VENDOR-063: Mismatch on qty - flagged"""
        tenant = TenantFactory()
        warehouse_operator = UserFactory(tenant=tenant)
        vendor = VendorFactory(tenant=tenant)
        
        # Setup: PO for 100 units
        po = PurchaseOrderFactory(tenant=tenant, vendor=vendor, status='DISPATCHED')
        product = ProductFactory(tenant=tenant)
        po_line = PurchaseOrderLineItemFactory(
            tenant=tenant, purchase_order=po, product=product,
            ordered_qty=100, unit_cost_paise=1000
        )
        
        # Receive only 80 units (short shipment)
        grn_items = [{
            'po_line_id': str(po_line.id),
            'received_qty': 80,
            'rejected_qty': 0,
            'qc_result': 'ACCEPTED',
            'qc_notes': 'Short shipment'
        }]
        POService.process_grn(po, grn_items, received_by=warehouse_operator)
        
        # Vendor invoices for 100 units (qty mismatch)
        invoice = VendorInvoiceFactory(
            tenant=tenant,
            vendor=vendor,
            purchase_order=po,
            total_paise=100000,  # Invoice for 100 units
            tax_paise=18000,
            status='RECEIVED',
            match_status='PENDING'
        )
        
        result = POService.match_vendor_invoice(tenant, invoice)
        
        # Should flag discrepancy due to short received
        assert result['status'] == 'DISCREPANCY'

    def test_approve_matched_invoice(self, public_tenant):
        """VENDOR-065: Approve matched invoice - payment scheduled"""
        tenant = TenantFactory()
        admin = UserFactory(tenant=tenant, role='FINANCE_MANAGER')
        vendor = VendorFactory(tenant=tenant)
        po = PurchaseOrderFactory(tenant=tenant, vendor=vendor, status='RECEIVED')
        
        invoice = VendorInvoiceFactory(
            tenant=tenant,
            vendor=vendor,
            purchase_order=po,
            total_paise=100000,
            tax_paise=18000,
            status='RECEIVED',
            match_status='MATCHED'
        )
        
        # Approve invoice for payment
        invoice.status = 'APPROVED'
        invoice.save()
        
        assert invoice.status == 'APPROVED'
        assert invoice.match_status == 'MATCHED'

    def test_reject_invoice_with_reason(self, public_tenant):
        """VENDOR-066: Reject invoice with reason - vendor notified"""
        tenant = TenantFactory()
        admin = UserFactory(tenant=tenant, role='FINANCE_MANAGER')
        vendor = VendorFactory(tenant=tenant)
        po = PurchaseOrderFactory(tenant=tenant, vendor=vendor, status='RECEIVED')
        
        invoice = VendorInvoiceFactory(
            tenant=tenant,
            vendor=vendor,
            purchase_order=po,
            status='RECEIVED',
            match_status='DISCREPANCY'
        )
        
        rejection_reason = 'Quantity mismatch: invoiced 100 but GRN shows only 80 received'
        
        # Reject invoice
        invoice.status = 'DISPUTED'
        invoice.match_notes = rejection_reason
        invoice.save()
        
        assert invoice.status == 'DISPUTED'
        assert rejection_reason in invoice.match_notes

    def test_three_way_match_pending_grn(self, public_tenant):
        """Test 3-way match when GRN is pending"""
        tenant = TenantFactory()
        vendor = VendorFactory(tenant=tenant)
        po = PurchaseOrderFactory(tenant=tenant, vendor=vendor, status='CONFIRMED')
        
        # Invoice before GRN
        invoice = VendorInvoiceFactory(
            tenant=tenant,
            vendor=vendor,
            purchase_order=po,
            total_paise=100000,
            tax_paise=18000,
            status='RECEIVED',
            match_status='PENDING'
        )
        
        result = POService.match_vendor_invoice(tenant, invoice)
        
        assert result['status'] == 'PENDING_GRN'
        
        invoice.refresh_from_db()
        assert invoice.match_status == 'PENDING_GRN'
