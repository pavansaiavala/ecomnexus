import pytest
from unittest.mock import patch, MagicMock
from apps.nexus_finance.services.reconciliation import ReconciliationService
from apps.nexus_finance.models import CarrierReconciliation, SettlementFile
from apps.nexus_payments.models import CODRemittance


class TestReconciliationServiceCarrierMatch:

    def test_exact_match_sets_status_matched(self, public_tenant):
        remittance = CODRemittance.objects.create(
            tenant=public_tenant,
            awb='TEST001',
            carrier='DELHIVERY',
            expected_paise=50000,
            received_paise=0,
            status='PENDING',
        )
        row = {'waybill': 'TEST001', 'cod_amount': '500.00', 'remittance_date': '2026-04-01'}
        result = ReconciliationService._match_carrier_row(public_tenant, row, 'DELHIVERY')

        remittance.refresh_from_db()
        assert result == 'MATCHED'
        assert remittance.status == 'MATCHED'
        assert remittance.received_paise == 50000

    def test_discrepancy_creates_carrier_reconciliation(self, public_tenant):
        remittance = CODRemittance.objects.create(
            tenant=public_tenant,
            awb='TEST002',
            carrier='SHIPROCKET',
            expected_paise=50000,
            received_paise=0,
            status='PENDING',
        )
        row = {'waybill': 'TEST002', 'cod_amount': '400.00', 'remittance_date': '2026-04-01'}
        result = ReconciliationService._match_carrier_row(public_tenant, row, 'SHIPROCKET')

        remittance.refresh_from_db()
        assert result == 'DISCREPANCY'
        assert remittance.status == 'DISCREPANCY'
        assert remittance.discrepancy_paise == 10000  # ₹100 short

        recon = CarrierReconciliation.objects.filter(tenant=public_tenant, type='COD_REMITTANCE').first()
        assert recon is not None
        assert recon.difference_paise == 10000

    def test_within_tolerance_is_matched(self, public_tenant):
        remittance = CODRemittance.objects.create(
            tenant=public_tenant,
            awb='TEST003',
            carrier='DELHIVERY',
            expected_paise=50000,
            received_paise=0,
            status='PENDING',
        )
        # 50 paise short — within ₹1 tolerance
        row = {'waybill': 'TEST003', 'cod_amount': '499.50', 'remittance_date': '2026-04-01'}
        result = ReconciliationService._match_carrier_row(public_tenant, row, 'DELHIVERY')
        assert result == 'MATCHED'

    def test_unknown_awb_returns_no_match(self, public_tenant):
        row = {'waybill': 'UNKNOWN99', 'cod_amount': '500.00'}
        result = ReconciliationService._match_carrier_row(public_tenant, row, 'DELHIVERY')
        assert result == 'NO_MATCH'
