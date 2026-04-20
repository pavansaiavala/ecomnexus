"""
ITC Reconciliation service — GSTR-2A / GSTR-2B match.

Responsibilities
----------------
1. ``ingest_gstr2a(tenant, csv_file, source_file=None)``
     Parses an uploaded GSTR-2A CSV (as downloaded from the GSTN portal)
     and persists one :class:`ITCRecord` row per line with
     ``status='UNCLAIMED'`` until a match runs.

2. ``run_match(tenant, year, month)``
     Compares the ingested 2A rows for a period against the tenant's
     purchase-side invoices (tax_engine / ERP push) and updates the
     ``status`` of each ITCRecord to one of::

        MATCHED       — vendor + invoice # + amount within ±₹1 tolerance
        MISMATCH      — both sides present, amounts differ beyond tolerance
        UNCLAIMED     — on 2A but no local purchase record
        MISSING_IN_2A — local purchase record with no 2A counterpart

Returns a summary dict the caller can render.
"""
from __future__ import annotations

import csv
import io
import logging
from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, Iterable, List, Optional, Tuple

logger = logging.getLogger(__name__)

# ± tolerance when matching amounts. 1 rupee = 100 paise.
AMOUNT_TOLERANCE_PAISE = 100


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _rupees_to_paise(value: Any) -> int:
    """Convert an incoming rupee-denominated CSV cell to paise."""
    if value in (None, ""):
        return 0
    try:
        # CSV exports from GSTN sometimes include commas: "1,234.56"
        cleaned = str(value).replace(",", "").strip()
        if not cleaned:
            return 0
        return int((Decimal(cleaned) * 100).quantize(Decimal('1')))
    except (InvalidOperation, ValueError):
        return 0


def _norm_invoice_number(value: Any) -> str:
    if not value:
        return ''
    return str(value).strip().upper().replace(' ', '')


def _norm_gstin(value: Any) -> str:
    if not value:
        return ''
    return str(value).strip().upper()


def _parse_period(row: Dict[str, str]) -> Tuple[Optional[int], Optional[int]]:
    """
    Try a few date columns found in official / exporter CSV templates.
    Returns (year, month) or (None, None) when unparseable.
    """
    candidates = (
        row.get('invoice_date'), row.get('Invoice Date'), row.get('Inv Date'),
        row.get('Date'), row.get('Bill Date'), row.get('Document Date'),
    )
    for raw in candidates:
        if not raw:
            continue
        text = str(raw).strip()
        for fmt in ("%d-%m-%Y", "%d/%m/%Y", "%Y-%m-%d", "%d-%b-%Y", "%d-%b-%y"):
            try:
                dt = datetime.strptime(text, fmt)
                return dt.year, dt.month
            except ValueError:
                continue
    return None, None


def _col(row: Dict[str, str], *keys: str, default: Any = "") -> Any:
    """Look up the first present key from a CSV row dict (case-sensitive)."""
    for k in keys:
        if k in row and row[k] not in (None, ''):
            return row[k]
    # case-insensitive fallback
    low = {k.lower().strip(): v for k, v in row.items()}
    for k in keys:
        v = low.get(k.lower().strip())
        if v not in (None, ''):
            return v
    return default


# ---------------------------------------------------------------------------
# Ingest
# ---------------------------------------------------------------------------

def ingest_gstr2a(tenant, csv_file, *, source_file: str = '') -> Dict[str, Any]:
    """
    Parse the uploaded GSTR-2A CSV and persist rows as ITCRecord.

    :param tenant: Tenant instance (required for scoping).
    :param csv_file: file-like (opened in text mode) OR bytes OR str.
    :param source_file: original filename (stored on each row for audit).

    Returns a summary dict::

        {
            "ingested": N,
            "matched": 0,
            "mismatched": 0,
            "unclaimed": N,     (same as ingested on first pass)
            "errors": [...]
        }
    """
    from apps.nexus_finance.models import ITCRecord

    text = _as_text(csv_file)
    reader = csv.DictReader(io.StringIO(text))

    created = 0
    errors: List[str] = []

    for idx, row in enumerate(reader, start=1):
        try:
            taxable = _rupees_to_paise(_col(row, 'taxable_value', 'Taxable Value', 'Taxable Amount'))
            igst = _rupees_to_paise(_col(row, 'igst', 'IGST', 'IGST Amount'))
            cgst = _rupees_to_paise(_col(row, 'cgst', 'CGST', 'CGST Amount'))
            sgst = _rupees_to_paise(_col(row, 'sgst', 'SGST', 'SGST Amount'))
            cess = _rupees_to_paise(_col(row, 'cess', 'Cess', 'Cess Amount'))
            inv_no = _norm_invoice_number(_col(row, 'invoice_number', 'Invoice No', 'Invoice Number'))
            vendor_gstin = _norm_gstin(_col(row, 'vendor_gstin', 'GSTIN', 'Supplier GSTIN', 'GSTIN of supplier'))

            if not inv_no or not vendor_gstin:
                errors.append(f"row {idx}: missing invoice_number or vendor_gstin")
                continue

            year, month = _parse_period(row)

            # Idempotent: one ITCRecord per (tenant, vendor_gstin, invoice_number, source='2A').
            ITCRecord.objects.update_or_create(
                tenant=tenant,
                vendor_gstin=vendor_gstin,
                invoice_number=inv_no,
                source='2A',
                defaults={
                    'taxable_paise': taxable,
                    'igst_paise': igst,
                    'cgst_paise': cgst,
                    'sgst_paise': sgst,
                    'cess_paise': cess,
                    'status': 'UNCLAIMED',
                    'source_file': source_file,
                    'period_year': year,
                    'period_month': month,
                },
            )
            created += 1
        except Exception as exc:
            logger.exception("ingest_gstr2a row %s failed: %s", idx, exc)
            errors.append(f"row {idx}: {exc}")

    return {
        'ingested': created,
        'matched': 0,
        'mismatched': 0,
        'unclaimed': created,
        'errors': errors,
    }


def _as_text(csv_file) -> str:
    """Accept a file-object (text or binary), bytes, or str and return text."""
    if isinstance(csv_file, (bytes, bytearray)):
        return csv_file.decode('utf-8-sig', errors='replace')
    if isinstance(csv_file, str):
        return csv_file
    # file-like
    data = csv_file.read()
    if isinstance(data, bytes):
        return data.decode('utf-8-sig', errors='replace')
    return data


# ---------------------------------------------------------------------------
# Match
# ---------------------------------------------------------------------------

def run_match(tenant, year: int, month: int) -> Dict[str, Any]:
    """
    Reconcile tenant's purchase-side Invoice records against the 2A
    rows ingested into ITCRecord.

    Strategy:
      1. Load 2A rows for the period.
      2. Load local purchase invoices for the period. "Purchase" is any
         Invoice whose ``gstin_seller`` is NOT the tenant's own seller
         GSTIN — i.e. we received this invoice from a vendor.
      3. Key both sides by (vendor_gstin, invoice_number_normalized).
      4. Walk both sides: update ITCRecord.status accordingly, and
         insert a MISSING_IN_2A row for locally-found invoices that have
         no 2A counterpart.

    Returns::

        {
            "period": "YYYY-MM",
            "matched": N, "mismatched": N, "unclaimed": N, "missing_in_2a": N,
            "records": [...]   # brief per-row status snapshot
        }
    """
    from apps.nexus_finance.models import ITCRecord, Invoice
    from apps.nexus_core.models import TenantSettings

    year = int(year)
    month = int(month)
    if not 1 <= month <= 12:
        raise ValueError(f"month must be 1..12, got {month}")

    own_gstin = _norm_gstin(TenantSettings.get(tenant, 'seller_gstin', '') or '')

    # ─── 1. 2A side ────────────────────────────────────────────────
    two_a = list(
        ITCRecord.objects.filter(
            tenant=tenant,
            source='2A',
            period_year=year,
            period_month=month,
            is_deleted=False,
        )
    )
    two_a_by_key: Dict[Tuple[str, str], Any] = {
        (r.vendor_gstin, _norm_invoice_number(r.invoice_number)): r
        for r in two_a
    }

    # ─── 2. Local purchase side ────────────────────────────────────
    import calendar
    _, last_day = calendar.monthrange(year, month)
    period_start = date(year, month, 1)
    period_end = date(year, month, last_day)

    purchases_qs = Invoice.objects.filter(
        tenant=tenant,
        created_at__date__gte=period_start,
        created_at__date__lte=period_end,
        is_deleted=False,
    )
    if own_gstin:
        purchases_qs = purchases_qs.exclude(gstin_seller__iexact=own_gstin)

    purchases = list(purchases_qs)
    purchases_by_key: Dict[Tuple[str, str], Any] = {}
    for inv in purchases:
        vendor = _norm_gstin(inv.gstin_seller)
        if not vendor:
            continue
        purchases_by_key[(vendor, _norm_invoice_number(inv.number))] = inv

    # ─── 3. Compare ────────────────────────────────────────────────
    matched = 0
    mismatched = 0
    unclaimed = 0
    missing = 0
    summary_rows: List[Dict[str, Any]] = []

    for key, rec in two_a_by_key.items():
        local = purchases_by_key.get(key)
        if local is None:
            rec.matched_invoice_id = None
            rec.status = 'UNCLAIMED'
            rec.save(update_fields=['status', 'matched_invoice_id', 'updated_at'])
            unclaimed += 1
            summary_rows.append({
                'invoice_number': rec.invoice_number,
                'vendor_gstin': rec.vendor_gstin,
                'status': 'UNCLAIMED',
            })
            continue

        total_local_paise = (
            int(local.subtotal_paise or 0)
            + int(local.igst_paise or 0)
            + int(local.cgst_paise or 0)
            + int(local.sgst_paise or 0)
            + int(local.cess_paise or 0)
        )
        total_2a_paise = (
            int(rec.taxable_paise or 0)
            + int(rec.igst_paise or 0)
            + int(rec.cgst_paise or 0)
            + int(rec.sgst_paise or 0)
            + int(rec.cess_paise or 0)
        )
        if abs(total_local_paise - total_2a_paise) <= AMOUNT_TOLERANCE_PAISE:
            rec.status = 'MATCHED'
            matched += 1
        else:
            rec.status = 'MISMATCH'
            mismatched += 1
        rec.matched_invoice_id = local.id
        rec.save(update_fields=['status', 'matched_invoice_id', 'updated_at'])
        summary_rows.append({
            'invoice_number': rec.invoice_number,
            'vendor_gstin': rec.vendor_gstin,
            'status': rec.status,
            'delta_paise': total_local_paise - total_2a_paise,
        })

    # Invoices present locally but not in 2A
    for key, local in purchases_by_key.items():
        if key in two_a_by_key:
            continue
        vendor_gstin, inv_no = key
        missing_rec, _ = ITCRecord.objects.update_or_create(
            tenant=tenant,
            vendor_gstin=vendor_gstin,
            invoice_number=inv_no,
            source='LOCAL',
            defaults={
                'taxable_paise': int(local.subtotal_paise or 0),
                'igst_paise': int(local.igst_paise or 0),
                'cgst_paise': int(local.cgst_paise or 0),
                'sgst_paise': int(local.sgst_paise or 0),
                'cess_paise': int(local.cess_paise or 0),
                'status': 'MISSING_IN_2A',
                'matched_invoice_id': local.id,
                'period_year': year,
                'period_month': month,
            },
        )
        missing += 1
        summary_rows.append({
            'invoice_number': inv_no,
            'vendor_gstin': vendor_gstin,
            'status': 'MISSING_IN_2A',
        })

    return {
        'period': f"{year:04d}-{month:02d}",
        'matched': matched,
        'mismatched': mismatched,
        'unclaimed': unclaimed,
        'missing_in_2a': missing,
        'total': matched + mismatched + unclaimed + missing,
        'records': summary_rows,
    }
