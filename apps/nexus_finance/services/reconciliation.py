"""
SettlementReconciliationService — parses carrier/platform settlement CSV files
and matches them against CODRemittance and Shipment records.

Carrier settlement CSV format (Delhivery/Shiprocket):
  waybill,order_id,cod_amount,remittance_date,status

Platform settlement CSV format (Amazon/Shopify):
  order_id,settlement_ref,gross_amount,commission,fulfilment_fee,net_amount

Matching logic:
  1. Parse SettlementFile.upload_url (CSV from MinIO/S3)
  2. For each row: look up CODRemittance by AWB or order_id
  3. Update CODRemittance.received_paise and status
  4. Create CarrierReconciliation for discrepancies
  5. Update SettlementFile.matched_count / discrepancy_count
"""
import csv
import io
import logging
from django.db import transaction
from django.utils import timezone

logger = logging.getLogger(__name__)


class ReconciliationService:

    @classmethod
    def process_settlement_file(cls, settlement_file) -> dict:
        """
        Parse and match a SettlementFile.
        Returns {matched, discrepancies, errors}.
        """
        from apps.nexus_finance.models import CarrierReconciliation, SettlementFile
        from apps.nexus_payments.models import CODRemittance

        matched = discrepancies = errors = 0

        try:
            csv_content = cls._fetch_csv(settlement_file.upload_url)

            # Use the per-carrier parser when available — each carrier has
            # its own CSV column names (AWB Number / waybill / Consignment
            # No …). The generic DictReader is kept as a fallback for
            # platform settlements or unknown carriers.
            rows: list[dict] = []
            used_parser = False
            if settlement_file.source == 'CARRIER' and settlement_file.carrier:
                try:
                    from apps.nexus_finance.services.settlement_parser import (
                        parse_settlement_csv,
                    )
                    parsed = parse_settlement_csv(settlement_file.carrier, csv_content)
                    if parsed:
                        rows = parsed
                        used_parser = True
                except Exception:
                    logger.exception(
                        'Per-carrier parser failed for %s; using generic',
                        settlement_file.carrier,
                    )
            if not rows:
                rows = list(csv.DictReader(io.StringIO(csv_content)))

            settlement_file.total_rows = len(rows)
            settlement_file.save(update_fields=['total_rows', 'updated_at'])

            for row in rows:
                try:
                    if settlement_file.source == 'CARRIER':
                        if used_parser:
                            # Normalize parser output → legacy row shape
                            match_row = {
                                'waybill': row.get('awb', ''),
                                'cod_amount': (row.get('amount_paise', 0) / 100)
                                if isinstance(row.get('amount_paise'), (int, float))
                                else 0,
                                'remittance_date': row.get('remittance_date', ''),
                                'ref': row.get('ref', ''),
                            }
                        else:
                            match_row = row
                        result = cls._match_carrier_row(
                            settlement_file.tenant, match_row,
                            settlement_file.carrier or ''
                        )
                    else:
                        result = cls._match_platform_row(
                            settlement_file.tenant, row,
                            settlement_file.platform or ''
                        )
                    if result == 'MATCHED':
                        matched += 1
                    elif result == 'DISCREPANCY':
                        discrepancies += 1
                except Exception:
                    errors += 1
                    logger.exception('Settlement row processing error: %s', row)

            settlement_file.matched_count    = matched
            settlement_file.discrepancy_count = discrepancies
            settlement_file.processed_at     = timezone.now()
            settlement_file.save(update_fields=[
                'matched_count', 'discrepancy_count', 'processed_at', 'updated_at'
            ])

        except Exception as exc:
            logger.exception('SettlementFile processing failed for %s: %s', settlement_file.id, exc)
            errors += 1

        return {'matched': matched, 'discrepancies': discrepancies, 'errors': errors}

    @classmethod
    def _match_carrier_row(cls, tenant, row: dict, carrier: str) -> str:
        """Match carrier settlement row to CODRemittance. Returns 'MATCHED', 'DISCREPANCY', or 'NO_MATCH'."""
        from apps.nexus_payments.models import CODRemittance
        from apps.nexus_finance.models import CarrierReconciliation

        awb = row.get('waybill', row.get('awb', '')).strip()
        if not awb:
            return 'NO_MATCH'

        try:
            cod_amount_paise = int(float(row.get('cod_amount', 0) or 0) * 100)
        except (ValueError, TypeError):
            cod_amount_paise = 0

        remittance = CODRemittance.objects.filter(
            tenant=tenant, awb=awb,
        ).first()

        if not remittance:
            return 'NO_MATCH'

        remittance.received_paise  = cod_amount_paise
        remittance.remittance_date = cls._parse_date(row.get('remittance_date', ''))
        remittance.remittance_ref  = row.get('settlement_ref', row.get('utr', ''))

        diff = remittance.expected_paise - cod_amount_paise
        if abs(diff) <= 100:  # ≤ ₹1 tolerance
            remittance.status = 'MATCHED'
            remittance.save(update_fields=['received_paise', 'remittance_date', 'remittance_ref', 'status', 'updated_at'])
            return 'MATCHED'
        else:
            remittance.status = 'DISCREPANCY'
            remittance.discrepancy_paise = abs(diff)
            remittance.save(update_fields=['received_paise', 'remittance_date', 'remittance_ref', 'status', 'discrepancy_paise', 'updated_at'])
            CarrierReconciliation.objects.create(
                tenant=tenant, carrier=carrier,
                type='COD_REMITTANCE',
                expected_paise=remittance.expected_paise,
                actual_paise=cod_amount_paise,
                difference_paise=abs(diff),
                status='PENDING',
                notes=f'AWB {awb}: expected ₹{remittance.expected_paise/100:.2f}, received ₹{cod_amount_paise/100:.2f}',
            )
            return 'DISCREPANCY'

    @classmethod
    def _match_platform_row(cls, tenant, row: dict, platform: str) -> str:
        """Match platform settlement row to MarketplaceOrder."""
        from apps.nexus_marketplace.models import MarketplaceOrder
        from apps.nexus_finance.models import PlatformSettlement
        external_id = row.get('order_id', row.get('AmazonOrderId', '')).strip()
        if not external_id:
            return 'NO_MATCH'
        order = MarketplaceOrder.objects.filter(tenant=tenant, external_order_id=external_id).first()
        if not order:
            return 'NO_MATCH'
        try:
            net = int(float(row.get('net_amount', row.get('net_payout', 0)) or 0) * 100)
        except (ValueError, TypeError):
            net = 0
        if abs(net - order.net_payout_paise) <= 100:
            return 'MATCHED'
        return 'DISCREPANCY'

    @staticmethod
    def _fetch_csv(url: str) -> str:
        """Fetch CSV from MinIO/S3 URL."""
        import requests
        r = requests.get(url, timeout=30)
        r.raise_for_status()
        return r.text

    @staticmethod
    def _parse_date(date_str: str):
        if not date_str:
            return None
        for fmt in ('%Y-%m-%d', '%d/%m/%Y', '%d-%m-%Y', '%m/%d/%Y'):
            try:
                from datetime import datetime
                return datetime.strptime(date_str.strip(), fmt).date()
            except ValueError:
                continue
        return None
