import uuid
from datetime import date

import pytest

from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_finance.models import (
    CarrierReconciliation,
    Invoice,
    PlatformSettlement,
    SettlementFile,
    TaxRule,
)

pytestmark = pytest.mark.django_db


class TestTaxRule:

    def test_create_tax_rule(self, public_tenant):
        tenant = TenantFactory()
        rule = TaxRule.objects.create(
            tenant=tenant, hsn_code='61091000',
            intra_state_rate=5, inter_state_rate=5,
            cess_rate=0, effective_from=date(2024, 1, 1),
        )
        assert rule.hsn_code == '61091000'
        assert rule.intra_state_rate == 5

    def test_unique_hsn_per_tenant_date(self, public_tenant):
        tenant = TenantFactory()
        TaxRule.objects.create(
            tenant=tenant, hsn_code='61091000',
            intra_state_rate=5, inter_state_rate=5,
            effective_from=date(2024, 1, 1),
        )
        with pytest.raises(Exception):
            TaxRule.objects.create(
                tenant=tenant, hsn_code='61091000',
                intra_state_rate=12, inter_state_rate=12,
                effective_from=date(2024, 1, 1),
            )


class TestInvoice:

    def test_create_invoice(self, public_tenant):
        tenant = TenantFactory()
        inv = Invoice.objects.create(
            tenant=tenant, order_id=uuid.uuid4(),
            number='INV-2026-00001', gstin_seller='29ABCDE1234F1Z5',
            subtotal_paise=100000, cgst_paise=9000, sgst_paise=9000,
            grand_total_paise=118000,
        )
        assert inv.grand_total_paise == 118000
        assert inv.total_tax_paise == 18000  # cgst + sgst

    def test_invoice_all_tax_fields(self, public_tenant):
        tenant = TenantFactory()
        inv = Invoice.objects.create(
            tenant=tenant, order_id=uuid.uuid4(), number='INV-TAX-TEST',
            cgst_paise=100, sgst_paise=200, igst_paise=300,
            cess_paise=50, vat_paise=75, grand_total_paise=10725,
        )
        assert inv.total_tax_paise == 725


class TestCarrierReconciliation:

    def test_create_recon(self, public_tenant):
        tenant = TenantFactory()
        recon = CarrierReconciliation.objects.create(
            tenant=tenant, carrier='shiprocket',
            type='COD_REMITTANCE', expected_paise=150000,
            actual_paise=148000, difference_paise=2000,
        )
        assert recon.status == 'PENDING'
        assert recon.difference_paise == 2000

    def test_all_recon_types(self, public_tenant):
        expected = {'COD_REMITTANCE', 'RTO_CHARGE', 'WEIGHT_DISPUTE', 'NDR_DISPUTE', 'POD_DISPUTE', 'LOST_SHIPMENT'}
        actual = {c[0] for c in CarrierReconciliation.TYPE_CHOICES}
        assert actual == expected


class TestSettlementFile:

    def test_create_settlement_file(self, public_tenant):
        tenant = TenantFactory()
        sf = SettlementFile.objects.create(
            tenant=tenant, source='CARRIER', carrier='delhivery',
            upload_url='https://s3.example.com/settlement.csv',
            period_start=date(2026, 3, 1), period_end=date(2026, 3, 31),
            total_rows=500, matched_count=490, discrepancy_count=10,
        )
        assert sf.discrepancy_count == 10


class TestPlatformSettlement:

    def test_create_platform_settlement(self, public_tenant):
        tenant = TenantFactory()
        ps = PlatformSettlement.objects.create(
            tenant=tenant, platform='AMAZON_IN',
            gross_paise=5000000, commission_paise=750000,
            fulfilment_fee_paise=250000, net_payout_paise=4000000,
            order_count=150,
            period_start=date(2026, 3, 1), period_end=date(2026, 3, 15),
        )
        assert ps.net_payout_paise == 4000000
        assert ps.order_count == 150
