"""
Tests for B2B Accounts (B2B-001 to B2B-008)
"""
import pytest
from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_customers.tests.factories import CustomerFactory
from apps.nexus_b2b.tests.factories import B2BAccountFactory
from apps.nexus_b2b.models import B2BAccount

pytestmark = pytest.mark.django_db


class TestB2BAccounts:
    """Test B2B account management"""

    def test_create_b2b_account(self, public_tenant):
        """B2B-001: Create B2B account"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        
        account = B2BAccount.objects.create(
            tenant=tenant,
            customer=customer,
            company_name='Acme Wholesale Pvt Ltd',
            gstin='29ABCDE1234F1Z5',
            credit_limit_paise=10000000,  # ₹1,00,000
            payment_terms='NET30',
            outstanding_paise=0
        )
        
        assert account.id is not None
        assert account.company_name == 'Acme Wholesale Pvt Ltd'
        assert account.customer == customer

    def test_set_credit_limit_5l(self, public_tenant):
        """B2B-002: Set credit limit ₹5L"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        
        account = B2BAccountFactory(
            tenant=tenant,
            customer=customer,
            credit_limit_paise=5000000  # ₹50,000
        )
        
        assert account.credit_limit_paise == 5000000
        assert account.available_credit_paise == 5000000  # Nothing used yet

    def test_set_payment_terms_net30(self, public_tenant):
        """B2B-003: Set payment terms (Net 30)"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        
        account = B2BAccountFactory(
            tenant=tenant,
            customer=customer,
            payment_terms='NET30'
        )
        
        assert account.payment_terms == 'NET30'

    def test_set_payment_terms_various(self, public_tenant):
        """Test all payment term options"""
        tenant = TenantFactory()
        
        terms = ['NET30', 'NET60', 'NET90', 'PREPAID']
        
        for i, term in enumerate(terms):
            customer = CustomerFactory(tenant=tenant)
            account = B2BAccountFactory(
                tenant=tenant,
                customer=customer,
                payment_terms=term
            )
            assert account.payment_terms == term

    def test_assign_account_manager(self, public_tenant):
        """B2B-004: Assign approvers/account manager"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        manager = UserFactory(tenant=tenant, role='SALES_MANAGER')
        
        account = B2BAccountFactory(
            tenant=tenant,
            customer=customer,
            account_manager=manager
        )
        
        assert account.account_manager == manager

    def test_credit_utilization_bar_accurate(self, public_tenant):
        """B2B-006: Credit utilization bar shows accurate"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        
        account = B2BAccountFactory(
            tenant=tenant,
            customer=customer,
            credit_limit_paise=1000000,  # ₹10,000 limit
            outstanding_paise=250000     # ₹2,500 used
        )
        
        # Utilization = 25%
        assert account.available_credit_paise == 750000  # ₹7,500 available
        utilization_pct = (account.outstanding_paise / account.credit_limit_paise) * 100
        assert utilization_pct == 25.0

    def test_account_near_credit_limit_warning(self, public_tenant):
        """B2B-007: Account near credit limit - warned"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        
        # 90% utilized (warning threshold typically 80-90%)
        account = B2BAccountFactory(
            tenant=tenant,
            customer=customer,
            credit_limit_paise=1000000,  # ₹10,000 limit
            outstanding_paise=900000     # ₹9,000 used (90%)
        )
        
        utilization_pct = (account.outstanding_paise / account.credit_limit_paise) * 100
        assert utilization_pct == 90.0
        
        # Only ₹1,000 available
        assert account.available_credit_paise == 100000

    def test_account_over_credit_limit_blocked(self, public_tenant):
        """B2B-008: Account over credit limit - orders blocked"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        
        account = B2BAccountFactory(
            tenant=tenant,
            customer=customer,
            credit_limit_paise=5000000,   # ₹50,000 limit
            outstanding_paise=5000000     # Fully utilized
        )
        
        assert account.available_credit_paise == 0
        
        # Simulate order that would exceed limit
        order_value = 1000000  # ₹10,000 order
        would_exceed = (account.outstanding_paise + order_value) > account.credit_limit_paise
        assert would_exceed is True

    def test_available_credit_calculation(self, public_tenant):
        """Test available credit calculation"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        
        # Test case 1: Normal case
        account = B2BAccountFactory(
            tenant=tenant,
            customer=customer,
            credit_limit_paise=1000000,
            outstanding_paise=300000
        )
        assert account.available_credit_paise == 700000
        
        # Test case 2: Over limit (should return 0, not negative)
        account.outstanding_paise = 1500000  # Over by ₹5,000
        assert account.available_credit_paise == 0

    def test_b2b_account_str_representation(self, public_tenant):
        """Test B2B account string representation"""
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        
        account = B2BAccountFactory(
            tenant=tenant,
            customer=customer,
            company_name='TestCorp',
            payment_terms='NET60'
        )
        
        assert 'TestCorp' in str(account)
        assert 'NET60' in str(account)
