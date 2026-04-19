import factory
from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_products.tests.factories import ProductFactory
from apps.nexus_vendors.models import (
    Vendor, VendorDocument, VendorProduct, PurchaseOrder,
    PurchaseOrderLineItem, GRN, GRNLineItem, VendorInvoice, VendorFinancialLedger
)


class VendorFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Vendor

    tenant = factory.SubFactory(TenantFactory)
    name = factory.Sequence(lambda n: f'Vendor {n}')
    code = factory.Sequence(lambda n: f'VEN{n:04d}')
    legal_name = factory.Sequence(lambda n: f'Vendor {n} Pvt Ltd')
    business_type = 'MANUFACTURER'
    primary_contact_name = factory.Faker('name')
    primary_contact_phone = factory.Sequence(lambda n: f'+9199000{n:05d}')
    primary_contact_email = factory.Sequence(lambda n: f'vendor{n}@supplier.com')
    gstin = factory.Sequence(lambda n: f'29ABCDE{n:04d}1Z5')
    pan = factory.Sequence(lambda n: f'ABCDE{n:04d}F')
    kyc_status = 'PENDING'
    bank_name = 'HDFC Bank'
    bank_account_number = factory.Sequence(lambda n: f'123456789{n:05d}')
    bank_ifsc = 'HDFC0001234'
    bank_account_name = factory.SelfAttribute('.legal_name')
    payment_terms = 'NET30'
    credit_period_days = 30
    advance_pct = 0
    is_active = True


class VendorDocumentFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = VendorDocument

    tenant = factory.SubFactory(TenantFactory)
    vendor = factory.SubFactory(VendorFactory)
    doc_type = 'GST_CERTIFICATE'
    file_url = 'https://storage.nexus.local/docs/gst_cert.pdf'
    file_name = 'gst_certificate.pdf'
    status = 'PENDING'


class VendorProductFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = VendorProduct

    tenant = factory.SubFactory(TenantFactory)
    vendor = factory.SubFactory(VendorFactory)
    vendor_sku = factory.Sequence(lambda n: f'VEN-SKU-{n:05d}')
    vendor_name = factory.Sequence(lambda n: f'Vendor Product {n}')
    description = 'Test vendor product description'
    hsn_code = '61091000'
    unit_cost_paise = 50000
    moq = 10
    lead_time_days = 7
    approval_status = 'PENDING'


class PurchaseOrderFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = PurchaseOrder

    tenant = factory.SubFactory(TenantFactory)
    vendor = factory.SubFactory(VendorFactory)
    po_number = factory.Sequence(lambda n: f'PO-2026-{n:05d}')
    status = 'DRAFT'
    warehouse_id = 'DEFAULT'
    total_paise = 100000
    auto_generated = False


class PurchaseOrderLineItemFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = PurchaseOrderLineItem

    tenant = factory.SubFactory(TenantFactory)
    purchase_order = factory.SubFactory(PurchaseOrderFactory)
    product = factory.SubFactory(ProductFactory)
    sku = factory.SelfAttribute('.product.sku')
    ordered_qty = 100
    received_qty = 0
    rejected_qty = 0
    invoiced_qty = 0
    unit_cost_paise = 1000
    hsn_code = '61091000'


class GRNFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = GRN

    tenant = factory.SubFactory(TenantFactory)
    purchase_order = factory.SubFactory(PurchaseOrderFactory)
    grn_number = factory.Sequence(lambda n: f'GRN-{n:08d}')
    status = 'PENDING'


class GRNLineItemFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = GRNLineItem

    tenant = factory.SubFactory(TenantFactory)
    grn = factory.SubFactory(GRNFactory)
    po_line = factory.SubFactory(PurchaseOrderLineItemFactory)
    received_qty = 100
    rejected_qty = 0
    qc_result = 'ACCEPTED'
    unit_cost_paise = 1000


class VendorInvoiceFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = VendorInvoice

    tenant = factory.SubFactory(TenantFactory)
    vendor = factory.SubFactory(VendorFactory)
    purchase_order = factory.SubFactory(PurchaseOrderFactory)
    invoice_number = factory.Sequence(lambda n: f'INV-VENDOR-{n:05d}')
    invoice_date = factory.Faker('date_object')
    total_paise = 100000
    tax_paise = 18000
    status = 'RECEIVED'
    match_status = 'PENDING'
