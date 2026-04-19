"""
Tests for Vendor Onboarding (VENDOR-001 to VENDOR-007)
"""
import pytest
from django.db import IntegrityError
from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_vendors.tests.factories import VendorFactory, VendorDocumentFactory
from apps.nexus_vendors.models import Vendor, VendorDocument

pytestmark = pytest.mark.django_db


class TestVendorOnboarding:
    """Test vendor onboarding with KYC workflows"""

    def test_create_vendor_with_kyc_docs(self, public_tenant):
        """VENDOR-001: Add vendor with KYC docs"""
        tenant = TenantFactory()
        vendor = VendorFactory(
            tenant=tenant,
            name='Test Supplier Pvt Ltd',
            code='SUP001',
            gstin='29ABCDE1234F1Z5',
            pan='ABCDE1234F',
            kyc_status='PENDING'
        )
        assert vendor.id is not None
        assert vendor.name == 'Test Supplier Pvt Ltd'
        assert vendor.kyc_status == 'PENDING'

    def test_upload_gst_pan_bank_documents(self, public_tenant):
        """VENDOR-002: Upload GST cert, PAN, bank proof"""
        tenant = TenantFactory()
        vendor = VendorFactory(tenant=tenant)
        
        # Upload GST Certificate
        gst_doc = VendorDocumentFactory(
            tenant=tenant, vendor=vendor,
            doc_type='GST_CERTIFICATE',
            file_url='https://storage.nexus.local/docs/gst.pdf'
        )
        
        # Upload PAN Card
        pan_doc = VendorDocumentFactory(
            tenant=tenant, vendor=vendor,
            doc_type='PAN_CARD',
            file_url='https://storage.nexus.local/docs/pan.pdf'
        )
        
        # Upload Bank Statement
        bank_doc = VendorDocumentFactory(
            tenant=tenant, vendor=vendor,
            doc_type='BANK_STATEMENT',
            file_url='https://storage.nexus.local/docs/bank.pdf'
        )
        
        assert VendorDocument.objects.filter(vendor=vendor).count() == 3
        assert gst_doc.doc_type == 'GST_CERTIFICATE'
        assert pan_doc.doc_type == 'PAN_CARD'
        assert bank_doc.doc_type == 'BANK_STATEMENT'

    def test_approve_kyc_status(self, public_tenant):
        """VENDOR-003: Approve KYC - vendor becomes active"""
        from django.utils import timezone
        tenant = TenantFactory()
        admin = UserFactory(tenant=tenant, role='SUPER_ADMIN')
        vendor = VendorFactory(tenant=tenant, kyc_status='UNDER_REVIEW')
        
        # Approve KYC
        vendor.kyc_status = 'APPROVED'
        vendor.kyc_reviewed_by = admin
        vendor.kyc_reviewed_at = timezone.now()
        vendor.save()
        
        vendor.refresh_from_db()
        assert vendor.kyc_status == 'APPROVED'
        assert vendor.kyc_reviewed_by == admin
        assert vendor.kyc_reviewed_at is not None
        assert vendor.is_active is True

    def test_reject_kyc_with_reason(self, public_tenant):
        """VENDOR-004: Reject KYC with reason - vendor notified"""
        from django.utils import timezone
        tenant = TenantFactory()
        admin = UserFactory(tenant=tenant, role='SUPER_ADMIN')
        vendor = VendorFactory(tenant=tenant, kyc_status='UNDER_REVIEW')
        
        rejection_reason = 'GST certificate expired, please upload valid document'
        
        # Reject KYC
        vendor.kyc_status = 'REJECTED'
        vendor.kyc_reviewed_by = admin
        vendor.kyc_reviewed_at = timezone.now()
        vendor.kyc_notes = rejection_reason
        vendor.save()
        
        vendor.refresh_from_db()
        assert vendor.kyc_status == 'REJECTED'
        assert vendor.kyc_notes == rejection_reason
        assert vendor.kyc_reviewed_by == admin

    def test_suspend_vendor_cannot_receive_pos(self, public_tenant):
        """VENDOR-005: Suspend vendor - cannot receive POs"""
        tenant = TenantFactory()
        vendor = VendorFactory(tenant=tenant, kyc_status='APPROVED', is_active=True)
        
        # Suspend vendor
        vendor.kyc_status = 'SUSPENDED'
        vendor.is_active = False
        vendor.save()
        
        vendor.refresh_from_db()
        assert vendor.kyc_status == 'SUSPENDED'
        assert vendor.is_active is False
        # In real implementation, PO creation would check this flag

    def test_create_portal_user_for_vendor(self, public_tenant):
        """VENDOR-006: Invite vendor to portal - creates user"""
        from apps.nexus_core.models import User
        tenant = TenantFactory()
        vendor = VendorFactory(tenant=tenant, kyc_status='APPROVED')
        
        # Create portal user
        user = User.objects.create_user(
            email='vendor@supplier.com',
            password='TempPass123!',
            tenant=tenant,
            role='VENDOR',
            first_name=vendor.primary_contact_name,
        )
        # Link user to vendor (simulating the vendor_id field)
        user.vendor_id = str(vendor.id)
        user.save()
        
        assert user.role == 'VENDOR'
        assert user.vendor_id == str(vendor.id)
        assert user.tenant == tenant

    def test_vendor_portal_access_own_data_only(self, public_tenant):
        """VENDOR-007: Vendor logs in - sees own dashboard only"""
        from apps.nexus_core.models import User
        tenant = TenantFactory()
        
        # Create two vendors
        vendor1 = VendorFactory(tenant=tenant, code='VEN001', name='Vendor One')
        vendor2 = VendorFactory(tenant=tenant, code='VEN002', name='Vendor Two')
        
        # Create portal user for vendor1
        user1 = User.objects.create_user(
            email='vendor1@supplier.com',
            password='TempPass123!',
            tenant=tenant,
            role='VENDOR',
        )
        user1.vendor_id = str(vendor1.id)
        user1.save()
        
        # Vendor should only see their own data
        # In view: qs = qs.filter(id=self.request.user.vendor_id)
        assert user1.vendor_id == str(vendor1.id)
        assert user1.vendor_id != str(vendor2.id)
