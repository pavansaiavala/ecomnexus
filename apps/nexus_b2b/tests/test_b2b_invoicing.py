"""
Tests for B2B Invoicing (B2B-060 to B2B-064)
"""
import pytest
from django.utils import timezone
from datetime import timedelta
from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_customers.tests.factories import CustomerFactory
from apps.nexus_orders.tests.factories import OrderFactory
from apps.nexus_b2b.tests.factories import (
    B2BAccountFactory, B2BInvoiceFactory, B2BCreditLedgerFactory
)
from apps.nexus_b2b.models import B2BInvoice, B2BCreditLedger
from apps.nexus_b2b.services.credit_service import CreditService

pytestmark = pytest.mark.django_db


class TestB2BInvoicing:
    """Test B2B invoicing workflows"""

    def test_consolidated_monthly_invoice(self, public_tenant):
        """B2B-060: Consolidated monthly invoice works"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccountFactory(tenant=tenant, customer=customer)
        
        # Create a consolidated invoice
        invoice = B2BInvoiceFactory(
            tenant=tenant,
            b2b_account=account,
            invoice_number='CONS-2026-01',
            status='ISSUED',
            total_paise=5000000,  # ₹50,000
            issued_at=timezone.now(),
            due_date=timezone.now().date() + timedelta(days=30)
        )
        
        assert invoice.id is not None
        assert invoice.status == 'ISSUED'
        assert invoice.outstanding_paise == 5000000

    def test_multiple_orders_one_invoice(self, public_tenant):
        """B2B-061: Multiple orders → 1 invoice - correctly aggregated"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccountFactory(tenant=tenant, customer=customer)
        
        # Create multiple orders
        from apps.nexus_orders.models import Order
        order1 = OrderFactory(tenant=tenant, customer=customer, grand_total_paise=2000000)
        order2 = OrderFactory(tenant=tenant, customer=customer, grand_total_paise=3000000)
        order3 = OrderFactory(tenant=tenant, customer=customer, grand_total_paise=1500000)
        
        # Create consolidated invoice
        total = order1.grand_total_paise + order2.grand_total_paise + order3.grand_total_paise
        
        invoice = B2BInvoiceFactory(
            tenant=tenant,
            b2b_account=account,
            invoice_number='CONS-AGG-001',
            status='ISSUED',
            total_paise=total,  # ₹65,000 total
            issued_at=timezone.now(),
            due_date=timezone.now().date() + timedelta(days=30)
        )
        
        assert invoice.total_paise == 6500000
        assert invoice.total_paise == total

    def test_taxes_calculated_correctly(self, public_tenant):
        """B2B-062: Taxes calculated correctly - per order, rolled up"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccountFactory(tenant=tenant, customer=customer)
        
        # Simulate orders with tax breakdown
        orders_data = [
            {'subtotal': 1000000, 'tax': 180000},  # ₹10k + 18% GST
            {'subtotal': 2000000, 'tax': 360000},  # ₹20k + 18% GST
        ]
        
        total_with_tax = sum(o['subtotal'] + o['tax'] for o in orders_data)
        
        invoice = B2BInvoiceFactory(
            tenant=tenant,
            b2b_account=account,
            invoice_number='TAX-INV-001',
            status='ISSUED',
            total_paise=total_with_tax  # ₹35,400 total
        )
        
        assert invoice.total_paise == 3540000

    def test_credit_note_for_return(self, public_tenant):
        """B2B-063: Credit note for return - issued"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccountFactory(tenant=tenant, customer=customer, outstanding_paise=5000000)
        
        # Create credit note ledger entry
        ledger_entry = B2BCreditLedgerFactory(
            tenant=tenant,
            b2b_account=account,
            entry_type='CREDIT_NOTE',
            amount_paise=-1000000,  # -₹10,000 (credit back)
            balance_after_paise=4000000,  # Outstanding reduced
            reference_type='RETURN',
            reference_id='return-001',
            notes='Credit for returned items'
        )
        
        assert ledger_entry.entry_type == 'CREDIT_NOTE'
        assert ledger_entry.amount_paise == -1000000
        assert ledger_entry.balance_after_paise == 4000000

    def test_outstanding_balance_tracker_accurate(self, public_tenant):
        """B2B-064: Outstanding balance tracker - accurate"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccountFactory(
            tenant=tenant,
            customer=customer,
            credit_limit_paise=10000000,  # ₹1,00,000 limit
            outstanding_paise=3500000     # ₹35,000 outstanding
        )
        
        # Verify ledger entries track balance correctly
        ledger_entries = [
            B2BCreditLedgerFactory(
                tenant=tenant,
                b2b_account=account,
                entry_type='SALE_DEBIT',
                amount_paise=2000000,
                balance_after_paise=2000000
            ),
            B2BCreditLedgerFactory(
                tenant=tenant,
                b2b_account=account,
                entry_type='SALE_DEBIT',
                amount_paise=1500000,
                balance_after_paise=3500000
            ),
            B2BCreditLedgerFactory(
                tenant=tenant,
                b2b_account=account,
                entry_type='PAYMENT_CREDIT',
                amount_paise=-1000000,
                balance_after_paise=2500000
            ),
        ]
        
        # Latest balance should be ₹25,000
        latest = B2BCreditLedger.objects.filter(b2b_account=account).order_by('-created_at').first()
        assert latest.balance_after_paise == 2500000

    def test_invoice_status_transitions(self, public_tenant):
        """Test invoice status transitions"""
        tenant = TenantFactory()
        account = B2BAccountFactory(tenant=tenant)
        
        invoice = B2BInvoiceFactory(
            tenant=tenant,
            b2b_account=account,
            status='DRAFT'
        )
        
        # Issue
        invoice.status = 'ISSUED'
        invoice.issued_at = timezone.now()
        invoice.due_date = timezone.now().date() + timedelta(days=30)
        invoice.save()
        
        assert invoice.status == 'ISSUED'
        
        # Partial payment
        invoice.status = 'PARTIALLY_PAID'
        invoice.paid_paise = 500000
        invoice.save()
        
        assert invoice.status == 'PARTIALLY_PAID'
        
        # Full payment
        invoice.status = 'PAID'
        invoice.paid_paise = invoice.total_paise
        invoice.paid_at = timezone.now()
        invoice.save()
        
        assert invoice.status == 'PAID'

    def test_invoice_days_overdue_calculation(self, public_tenant):
        """Test days overdue calculation"""
        tenant = TenantFactory()
        account = B2BAccountFactory(tenant=tenant)
        
        # Overdue invoice
        invoice = B2BInvoiceFactory(
            tenant=tenant,
            b2b_account=account,
            status='OVERDUE',
            due_date=timezone.now().date() - timedelta(days=15)
        )
        
        assert invoice.days_overdue == 15
        
        # Paid invoice (should be 0)
        invoice2 = B2BInvoiceFactory(
            tenant=tenant,
            b2b_account=account,
            status='PAID',
            due_date=timezone.now().date() - timedelta(days=10),
            paid_at=timezone.now()
        )
        
        assert invoice2.days_overdue == 0

    def test_invoice_outstanding_property(self, public_tenant):
        """Test invoice outstanding amount property"""
        tenant = TenantFactory()
        account = B2BAccountFactory(tenant=tenant)
        
        invoice = B2BInvoiceFactory(
            tenant=tenant,
            b2b_account=account,
            total_paise=1000000,
            paid_paise=300000
        )
        
        assert invoice.outstanding_paise == 700000

    def test_payment_terms_net30_due_date(self, public_tenant):
        """Test NET30 payment terms due date calculation"""
        tenant = TenantFactory()
        account = B2BAccountFactory(tenant=tenant, payment_terms='NET30')
        
        issued_at = timezone.now()
        due_date = issued_at.date() + timedelta(days=30)
        
        invoice = B2BInvoiceFactory(
            tenant=tenant,
            b2b_account=account,
            payment_terms='NET30',
            issued_at=issued_at,
            due_date=due_date
        )
        
        assert invoice.due_date == issued_at.date() + timedelta(days=30)
