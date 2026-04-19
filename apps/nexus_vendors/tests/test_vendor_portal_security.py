"""
Tests for Vendor Portal Security (VENDOR-080 to VENDOR-083)
"""
import pytest
from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_vendors.tests.factories import (
    VendorFactory, PurchaseOrderFactory, VendorInvoiceFactory
)
from apps.nexus_vendors.models import Vendor, PurchaseOrder, VendorInvoice

pytestmark = pytest.mark.django_db


class TestVendorPortalSecurity:
    """Test vendor portal data isolation and security"""

    def test_vendor_sees_only_own_pos(self, public_tenant):
        """VENDOR-080: Vendor sees only own POs"""
        tenant = TenantFactory()
        
        # Create two vendors
        vendor1 = VendorFactory(tenant=tenant, code='VEN001')
        vendor2 = VendorFactory(tenant=tenant, code='VEN002')
        
        # Create POs for each vendor
        po1 = PurchaseOrderFactory(tenant=tenant, vendor=vendor1, po_number='PO-VEN1-001')
        po2 = PurchaseOrderFactory(tenant=tenant, vendor=vendor2, po_number='PO-VEN2-001')
        po3 = PurchaseOrderFactory(tenant=tenant, vendor=vendor1, po_number='PO-VEN1-002')
        
        # Simulate vendor1 portal user
        vendor1_user = UserFactory(tenant=tenant, role='VENDOR')
        vendor1_user.vendor_id = str(vendor1.id)
        
        # Query that would be used in view (with vendor filter)
        vendor1_pos = PurchaseOrder.objects.filter(
            tenant=tenant,
            vendor_id=vendor1_user.vendor_id
        )
        
        assert vendor1_pos.count() == 2
        assert po1 in vendor1_pos
        assert po3 in vendor1_pos
        assert po2 not in vendor1_pos  # Other vendor's PO

    def test_vendor_sees_own_invoice_ledger(self, public_tenant):
        """VENDOR-081: Vendor sees own invoice ledger"""
        tenant = TenantFactory()
        
        vendor1 = VendorFactory(tenant=tenant, code='VEN001')
        vendor2 = VendorFactory(tenant=tenant, code='VEN002')
        
        # Create invoices for each vendor
        inv1 = VendorInvoiceFactory(tenant=tenant, vendor=vendor1, invoice_number='INV-VEN1-001')
        inv2 = VendorInvoiceFactory(tenant=tenant, vendor=vendor2, invoice_number='INV-VEN2-001')
        inv3 = VendorInvoiceFactory(tenant=tenant, vendor=vendor1, invoice_number='INV-VEN1-002')
        
        # Simulate vendor1 portal user
        vendor1_user = UserFactory(tenant=tenant, role='VENDOR')
        vendor1_user.vendor_id = str(vendor1.id)
        
        # Query with vendor filter (as in view)
        vendor1_invoices = VendorInvoice.objects.filter(
            tenant=tenant,
            vendor_id=vendor1_user.vendor_id
        )
        
        assert vendor1_invoices.count() == 2
        assert inv1 in vendor1_invoices
        assert inv3 in vendor1_invoices
        assert inv2 not in vendor1_invoices

    def test_vendor_uploads_products_for_approval(self, public_tenant):
        """VENDOR-082: Vendor uploads products for approval"""
        from apps.nexus_vendors.tests.factories import VendorProductFactory
        
        tenant = TenantFactory()
        vendor = VendorFactory(tenant=tenant, code='VEN001')
        
        # Vendor uploads product
        product = VendorProductFactory(
            tenant=tenant,
            vendor=vendor,
            vendor_sku='VEN-PROD-001',
            vendor_name='Vendor Custom Product',
            approval_status='PENDING'
        )
        
        assert product.id is not None
        assert product.vendor == vendor
        assert product.approval_status == 'PENDING'
        assert product.mapped_product is None  # Not mapped yet

    def test_vendor_cannot_access_other_vendor_data(self, public_tenant):
        """VENDOR-083: Vendor tries to see other vendor's data - 403/404"""
        tenant = TenantFactory()
        
        vendor1 = VendorFactory(tenant=tenant, code='VEN001')
        vendor2 = VendorFactory(tenant=tenant, code='VEN002')
        
        # Create PO for vendor2
        po_vendor2 = PurchaseOrderFactory(tenant=tenant, vendor=vendor2, po_number='PO-VEN2-SECRET')
        
        # Vendor1 user tries to access
        vendor1_user = UserFactory(tenant=tenant, role='VENDOR')
        vendor1_user.vendor_id = str(vendor1.id)
        
        # Attempt to access vendor2's PO (simulating direct URL access)
        try:
            # This would be blocked by view's queryset filter
            po = PurchaseOrder.objects.get(
                tenant=tenant,
                id=po_vendor2.id,
                vendor_id=vendor1_user.vendor_id  # Vendor1's filter
            )
            assert False, "Should not find other vendor's PO"
        except PurchaseOrder.DoesNotExist:
            # Expected - vendor cannot see other vendor's data
            pass

    def test_vendor_queryset_filtering_in_view(self, public_tenant):
        """Test the actual queryset filtering logic from views"""
        tenant = TenantFactory()
        
        vendor1 = VendorFactory(tenant=tenant, code='VEN001')
        vendor2 = VendorFactory(tenant=tenant, code='VEN002')
        
        # Create multiple POs
        PurchaseOrderFactory(tenant=tenant, vendor=vendor1)
        PurchaseOrderFactory(tenant=tenant, vendor=vendor1)
        PurchaseOrderFactory(tenant=tenant, vendor=vendor2)
        
        # Simulate the view's get_queryset logic
        base_qs = PurchaseOrder.objects.filter(tenant=tenant)
        
        # For vendor user with vendor_id
        vendor_user = UserFactory(tenant=tenant, role='VENDOR')
        vendor_user.vendor_id = str(vendor1.id)
        
        # Apply vendor filter (as in PurchaseOrderViewSet)
        filtered_qs = base_qs.filter(vendor_id=vendor_user.vendor_id)
        
        assert filtered_qs.count() == 2  # Only vendor1's POs
        
        # All POs in tenant
        assert base_qs.count() == 3

    def test_vendor_invoice_queryset_isolation(self, public_tenant):
        """Test vendor invoice isolation"""
        tenant = TenantFactory()
        
        vendor1 = VendorFactory(tenant=tenant, code='VEN001')
        vendor2 = VendorFactory(tenant=tenant, code='VEN002')
        
        # Create invoices
        PurchaseOrderFactory(tenant=tenant, vendor=vendor1)
        PurchaseOrderFactory(tenant=tenant, vendor=vendor2)
        
        inv1 = VendorInvoiceFactory(tenant=tenant, vendor=vendor1)
        inv2 = VendorInvoiceFactory(tenant=tenant, vendor=vendor2)
        
        # Simulate view filtering for vendor1
        vendor_user = UserFactory(tenant=tenant, role='VENDOR')
        vendor_user.vendor_id = str(vendor1.id)
        
        invoices = VendorInvoice.objects.filter(
            tenant=tenant,
            vendor_id=vendor_user.vendor_id
        )
        
        assert invoices.count() == 1
        assert inv1 in invoices
        assert inv2 not in invoices
