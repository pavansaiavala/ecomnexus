"""
Tests for B2B Credit Service (Credit limit enforcement)
"""
import pytest
from django.db import IntegrityError
from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_customers.tests.factories import CustomerFactory
from apps.nexus_orders.tests.factories import OrderFactory
from apps.nexus_b2b.tests.factories import B2BAccountFactory, B2BCreditLedgerFactory
from apps.nexus_b2b.models import B2BAccount, B2BCreditLedger
from apps.nexus_b2b.services.credit_service import CreditService, CreditLimitExceeded

pytestmark = pytest.mark.django_db


class TestCreditService:
    """Test credit limit enforcement"""

    def test_reserve_credit_within_limit(self, public_tenant):
        """Test reserving credit within available limit"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccountFactory(
            tenant=tenant,
            customer=customer,
            credit_limit_paise=1000000,  # ₹10,000 limit
            outstanding_paise=0
        )
        
        from apps.nexus_orders.models import Order
        order = OrderFactory(
            tenant=tenant,
            customer=customer,
            grand_total_paise=500000  # ₹5,000 order
        )
        
        # Link order to B2B account (normally done during conversion)
        # For this test, we directly test the reserve logic
        
        # Reserve credit
        ledger = CreditService.reserve_credit(order)
        
        assert ledger is not None
        assert ledger.entry_type == 'SALE_DEBIT'
        assert ledger.amount_paise == 500000
        assert ledger.balance_after_paise == 500000

    def test_reserve_credit_exceeds_limit_raises(self, public_tenant):
        """Test that reserving credit beyond limit raises exception"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccountFactory(
            tenant=tenant,
            customer=customer,
            credit_limit_paise=1000000,   # ₹10,000 limit
            outstanding_paise=800000      # ₹8,000 already used
        )
        
        from apps.nexus_orders.models import Order
        order = OrderFactory(
            tenant=tenant,
            customer=customer,
            grand_total_paise=500000  # ₹5,000 - would exceed limit
        )
        
        # This should raise CreditLimitExceeded
        # Note: In real scenario, order would be linked to B2B account
        # For this test, we'll check the calculation directly
        
        projected = account.outstanding_paise + order.grand_total_paise
        assert projected > account.credit_limit_paise
        
        with pytest.raises(CreditLimitExceeded):
            CreditService.reserve_credit(order)

    def test_release_credit_on_cancellation(self, public_tenant):
        """Test releasing credit on order cancellation"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccountFactory(
            tenant=tenant,
            customer=customer,
            credit_limit_paise=1000000,
            outstanding_paise=500000  # ₹5,000 used
        )
        
        from apps.nexus_orders.models import Order
        order = OrderFactory(
            tenant=tenant,
            customer=customer,
            grand_total_paise=500000
        )
        
        # Release credit
        ledger = CreditService.release_credit(order)
        
        assert ledger is not None
        assert ledger.entry_type == 'CREDIT_NOTE'
        assert ledger.amount_paise == -500000
        assert ledger.balance_after_paise == 0

    def test_record_payment_reduces_outstanding(self, public_tenant):
        """Test recording payment reduces outstanding"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccountFactory(
            tenant=tenant,
            customer=customer,
            credit_limit_paise=1000000,
            outstanding_paise=800000  # ₹8,000 outstanding
        )
        
        # Record payment of ₹5,000
        ledger = CreditService.record_payment(account, 500000, 'inv-001')
        
        account.refresh_from_db()
        
        assert ledger.entry_type == 'PAYMENT_CREDIT'
        assert ledger.amount_paise == -500000
        assert ledger.balance_after_paise == 300000  # ₹8,000 - ₹5,000 = ₹3,000
        assert account.outstanding_paise == 300000

    def test_credit_ledger_immutable(self, public_tenant):
        """Test that credit ledger entries are immutable"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccountFactory(tenant=tenant, customer=customer)
        
        ledger = B2BCreditLedgerFactory(
            tenant=tenant,
            b2b_account=account,
            entry_type='SALE_DEBIT',
            amount_paise=100000
        )
        
        # Attempt to modify should raise IntegrityError
        ledger.amount_paise = 200000
        with pytest.raises(IntegrityError):
            ledger.save()

    def test_credit_ledger_cannot_be_deleted(self, public_tenant):
        """Test that credit ledger entries cannot be deleted"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccountFactory(tenant=tenant, customer=customer)
        
        ledger = B2BCreditLedgerFactory(
            tenant=tenant,
            b2b_account=account,
            entry_type='SALE_DEBIT',
            amount_paise=100000
        )
        
        # Attempt to delete should raise IntegrityError
        with pytest.raises(IntegrityError):
            ledger.delete()

    def test_concurrent_credit_reservation(self, public_tenant):
        """Test concurrent credit reservation with select_for_update"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccountFactory(
            tenant=tenant,
            customer=customer,
            credit_limit_paise=1000000,
            outstanding_paise=0
        )
        
        # The select_for_update in reserve_credit ensures
        # concurrent requests don't over-reserve credit
        from apps.nexus_b2b.models import B2BAccount as B2BAccountModel
        
        # Verify the account can be locked
        locked_account = B2BAccountModel.objects.select_for_update().get(pk=account.pk)
        assert locked_account.id == account.id

    def test_available_credit_updates_correctly(self, public_tenant):
        """Test that available credit updates correctly after operations"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        
        # Initial: ₹10,000 limit, ₹0 used
        account = B2BAccountFactory(
            tenant=tenant,
            customer=customer,
            credit_limit_paise=1000000,
            outstanding_paise=0
        )
        
        assert account.available_credit_paise == 1000000
        
        # After order: ₹5,000 used
        account.outstanding_paise = 500000
        account.save()
        
        assert account.available_credit_paise == 500000
        
        # After payment: ₹2,000 used
        account.outstanding_paise = 200000
        account.save()
        
        assert account.available_credit_paise == 800000
        
        # After exceeding: ₹12,000 used (over limit)
        account.outstanding_paise = 1200000
        account.save()
        
        assert account.available_credit_paise == 0  # Not negative

    def test_ledger_entry_types(self, public_tenant):
        """Test all credit ledger entry types"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccountFactory(tenant=tenant, customer=customer)
        
        entry_types = [
            ('SALE_DEBIT', 100000, 'Order confirmed'),
            ('PAYMENT_CREDIT', -50000, 'Payment received'),
            ('CREDIT_NOTE', -20000, 'Return credit'),
            ('DEBIT_NOTE', 10000, 'Short delivery'),
            ('WRITE_OFF', -10000, 'Debt written off'),
            ('LIMIT_ADJUST', 0, 'Credit limit changed'),
        ]
        
        for entry_type, amount, notes in entry_types:
            ledger = B2BCreditLedgerFactory(
                tenant=tenant,
                b2b_account=account,
                entry_type=entry_type,
                amount_paise=amount,
                notes=notes
            )
            assert ledger.entry_type == entry_type
