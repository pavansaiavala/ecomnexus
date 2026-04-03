"""
Per-carrier settlement CSV parsers for COD remittance reconciliation.

Each parser reads a carrier-specific CSV format and returns normalised rows:
[{"awb": str, "amount_paise": int, "remittance_date": str, "ref": str}, ...]
"""

import csv
import logging
from io import StringIO

logger = logging.getLogger(__name__)


def parse_settlement_csv(carrier: str, csv_content: str) -> list[dict]:
    """Route to the correct parser based on carrier code."""
    parsers = {
        'SHIPROCKET': _parse_shiprocket,
        'DELHIVERY': _parse_delhivery,
        'EKART': _parse_ekart,
        'BLUEDART': _parse_bluedart,
        'DTDC': _parse_dtdc,
        'NIMBUSPOST': _parse_nimbuspost,
    }
    parser = parsers.get(carrier.upper())
    if not parser:
        logger.warning("No settlement parser for carrier: %s", carrier)
        return []

    try:
        return parser(csv_content)
    except Exception as e:
        logger.exception("Settlement CSV parse failed for %s: %s", carrier, e)
        return []


def _parse_shiprocket(csv_content: str) -> list[dict]:
    """
    Shiprocket CSV columns:
    AWB Number, Order ID, COD Amount, Remittance Date, UTR Number, Status
    """
    reader = csv.DictReader(StringIO(csv_content))
    rows = []
    for row in reader:
        try:
            rows.append({
                'awb': row.get('AWB Number', '').strip(),
                'amount_paise': int(float(row.get('COD Amount', 0)) * 100),
                'remittance_date': row.get('Remittance Date', ''),
                'ref': row.get('UTR Number', ''),
            })
        except (ValueError, TypeError):
            continue
    return rows


def _parse_delhivery(csv_content: str) -> list[dict]:
    """
    Delhivery CSV columns:
    Waybill, Client Order ID, COD Amount, Settlement Date, Transaction ID
    """
    reader = csv.DictReader(StringIO(csv_content))
    rows = []
    for row in reader:
        try:
            rows.append({
                'awb': row.get('Waybill', '').strip(),
                'amount_paise': int(float(row.get('COD Amount', 0)) * 100),
                'remittance_date': row.get('Settlement Date', ''),
                'ref': row.get('Transaction ID', ''),
            })
        except (ValueError, TypeError):
            continue
    return rows


def _parse_ekart(csv_content: str) -> list[dict]:
    """
    Ekart CSV columns:
    Tracking ID, Order No, COD Value, Remittance Date, Reference No
    """
    reader = csv.DictReader(StringIO(csv_content))
    rows = []
    for row in reader:
        try:
            rows.append({
                'awb': row.get('Tracking ID', '').strip(),
                'amount_paise': int(float(row.get('COD Value', 0)) * 100),
                'remittance_date': row.get('Remittance Date', ''),
                'ref': row.get('Reference No', ''),
            })
        except (ValueError, TypeError):
            continue
    return rows


def _parse_bluedart(csv_content: str) -> list[dict]:
    """
    BlueDart CSV columns:
    AWB No, Shipment No, COD Amt, Payment Date, Cheque/UTR No
    """
    reader = csv.DictReader(StringIO(csv_content))
    rows = []
    for row in reader:
        try:
            rows.append({
                'awb': row.get('AWB No', '').strip(),
                'amount_paise': int(float(row.get('COD Amt', 0)) * 100),
                'remittance_date': row.get('Payment Date', ''),
                'ref': row.get('Cheque/UTR No', ''),
            })
        except (ValueError, TypeError):
            continue
    return rows


def _parse_dtdc(csv_content: str) -> list[dict]:
    """
    DTDC CSV columns:
    CN No, Booking Ref, COD Amount, Remit Date, Bank Ref
    """
    reader = csv.DictReader(StringIO(csv_content))
    rows = []
    for row in reader:
        try:
            rows.append({
                'awb': row.get('CN No', '').strip(),
                'amount_paise': int(float(row.get('COD Amount', 0)) * 100),
                'remittance_date': row.get('Remit Date', ''),
                'ref': row.get('Bank Ref', ''),
            })
        except (ValueError, TypeError):
            continue
    return rows


def _parse_nimbuspost(csv_content: str) -> list[dict]:
    """
    NimbusPost CSV columns:
    AWB, Order ID, Courier, COD Amount, Settlement Date, UTR
    """
    reader = csv.DictReader(StringIO(csv_content))
    rows = []
    for row in reader:
        try:
            rows.append({
                'awb': row.get('AWB', '').strip(),
                'amount_paise': int(float(row.get('COD Amount', 0)) * 100),
                'remittance_date': row.get('Settlement Date', ''),
                'ref': row.get('UTR', ''),
            })
        except (ValueError, TypeError):
            continue
    return rows
