import pytest

from apps.nexus_b2b.models import B2BAccount, B2BPriceTier, B2BPurchaseOrder
from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_customers.tests.factories import CustomerFactory
from apps.nexus_products.tests.factories import ProductFactory

pytestmark = pytest.mark.django_db


class TestB2BAccount:
    def test_create_account(self, public_tenant):
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccount.objects.create(
            tenant=tenant, customer=customer,
            company_name='Acme Wholesale', gstin='29ABCDE1234F1Z5',
            credit_limit_paise=10000000, payment_terms='NET30',
        )
        assert account.available_credit_paise == 10000000

    def test_available_credit(self, public_tenant):
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccount.objects.create(
            tenant=tenant, customer=customer, company_name='Test Co',
            credit_limit_paise=5000000, outstanding_paise=3000000,
        )
        assert account.available_credit_paise == 2000000


class TestB2BPurchaseOrder:
    def test_create_po(self, public_tenant):
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccount.objects.create(
            tenant=tenant, customer=customer, company_name='PO Test Co',
        )
        po = B2BPurchaseOrder.objects.create(
            tenant=tenant, b2b_account=account,
            po_number='PO-2026-001',
            items_json=[{'sku': 'SKU-001', 'qty': 100}],
            total_paise=9990000,
        )
        assert po.status == 'PENDING'
        assert po.credit_check_passed is False

    def test_unique_po_number(self, public_tenant):
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        account = B2BAccount.objects.create(
            tenant=tenant, customer=customer, company_name='Unique PO Co',
        )
        B2BPurchaseOrder.objects.create(
            tenant=tenant, b2b_account=account, po_number='PO-DUP',
        )
        with pytest.raises(Exception):
            B2BPurchaseOrder.objects.create(
                tenant=tenant, b2b_account=account, po_number='PO-DUP',
            )


class TestB2BPriceTier:
    def test_create_tier(self, public_tenant):
        tenant = TenantFactory()
        product = ProductFactory(tenant=tenant)
        tier = B2BPriceTier.objects.create(
            tenant=tenant, product=product,
            min_quantity=50, price_paise=85000,
        )
        assert tier.min_quantity == 50
        assert tier.b2b_account is None  # applies to all
