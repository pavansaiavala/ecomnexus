import factory
from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_customers.tests.factories import CustomerFactory
from apps.nexus_products.tests.factories import ProductFactory
from apps.nexus_b2b.models import (
    B2BAccount, B2BPurchaseOrder, B2BPriceTier,
    B2BQuote, B2BApprovalRecord, B2BInvoice, B2BCreditLedger
)


class B2BAccountFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = B2BAccount

    tenant = factory.SubFactory(TenantFactory)
    customer = factory.SubFactory(CustomerFactory)
    company_name = factory.Sequence(lambda n: f'B2B Company {n}')
    gstin = factory.Sequence(lambda n: f'29ABCDE{n:04d}1Z5')
    credit_limit_paise = 5000000  # ₹50,000 default
    payment_terms = 'NET30'
    outstanding_paise = 0


class B2BPurchaseOrderFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = B2BPurchaseOrder

    tenant = factory.SubFactory(TenantFactory)
    b2b_account = factory.SubFactory(B2BAccountFactory)
    po_number = factory.Sequence(lambda n: f'B2B-PO-{n:05d}')
    items_json = factory.LazyFunction(lambda: [{'sku': 'SKU-001', 'qty': 100}])
    total_paise = 1000000  # ₹10,000
    status = 'PENDING'
    credit_check_passed = False


class B2BPriceTierFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = B2BPriceTier

    tenant = factory.SubFactory(TenantFactory)
    product = factory.SubFactory(ProductFactory)
    b2b_account = factory.SubFactory(B2BAccountFactory)
    min_quantity = 50
    price_paise = 85000  # ₹850 (vs retail ₹999)


class B2BQuoteFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = B2BQuote

    tenant = factory.SubFactory(TenantFactory)
    b2b_account = factory.SubFactory(B2BAccountFactory)
    quote_number = factory.Sequence(lambda n: f'QT-2026-{n:05d}')
    status = 'DRAFT'
    line_items_json = factory.LazyFunction(lambda: [{
        'product_id': 'prod-001',
        'sku': 'SKU-001',
        'qty': 100,
        'unit_price_paise': 90000,
        'discount_paise': 0
    }])
    subtotal_paise = 9000000
    total_paise = 9000000
    payment_terms = 'NET30'


class B2BApprovalRecordFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = B2BApprovalRecord

    tenant = factory.SubFactory(TenantFactory)
    b2b_account = factory.SubFactory(B2BAccountFactory)
    required_role = 'SALES_MANAGER'
    decision = 'PENDING'
    order_value_paise = 5000000  # ₹50,000


class B2BInvoiceFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = B2BInvoice

    tenant = factory.SubFactory(TenantFactory)
    b2b_account = factory.SubFactory(B2BAccountFactory)
    invoice_number = factory.Sequence(lambda n: f'B2B-INV-{n:05d}')
    status = 'DRAFT'
    total_paise = 1000000  # ₹10,000
    paid_paise = 0
    payment_terms = 'NET30'


class B2BCreditLedgerFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = B2BCreditLedger

    tenant = factory.SubFactory(TenantFactory)
    b2b_account = factory.SubFactory(B2BAccountFactory)
    entry_type = 'SALE_DEBIT'
    amount_paise = 1000000
    balance_after_paise = 1000000
    reference_type = 'ORDER'
    reference_id = factory.Sequence(lambda n: f'order-{n}')
