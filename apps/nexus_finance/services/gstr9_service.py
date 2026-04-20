"""
GSTR-9 Service — annual GST return generator.

Aggregates 12 monthly GSTR-3B summaries for an Indian financial year
(April → March) and reconciles the totals against GSTR-1.

Output shape loosely follows the GSTN GSTR-9 JSON schema, with a
``_discrepancies`` key that surfaces any 3B ↔ 1 mismatches for the
accountant to review.

Covers Phase 2.5.
"""
from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

# Rupee tolerance when comparing GSTR-3B ↔ GSTR-1 totals. Anything inside
# this band is reported as "matched" to avoid false positives from
# floating-point rounding across 12 months.
DISCREPANCY_TOLERANCE_RUPEES = 1.00


def _parse_financial_year(fy: str) -> Tuple[int, int]:
    """
    Accepts "2025-26", "2025-2026", "FY2025-26", "FY25-26".
    Returns (start_year, end_year) e.g. (2025, 2026).
    """
    if not fy:
        raise ValueError("financial_year is required")
    s = fy.strip().upper().replace("FY", "").replace(" ", "")
    if "-" not in s:
        raise ValueError(f"Bad financial_year: {fy!r}")
    a, b = s.split("-", 1)
    start = int(a)
    if len(b) == 2:
        # 2025-26 → 2025, 2026
        end = (start // 100) * 100 + int(b)
        if end <= start:
            end += 100
    else:
        end = int(b)
    if start >= end:
        raise ValueError(f"Start year {start} must precede end year {end}")
    return start, end


class GSTR9Service:
    """
    Build a GSTR-9 annual return payload for ``(tenant, financial_year)``.

    Indian FY runs Apr → Mar. ``"2025-26"`` expands to Apr 2025 → Mar 2026.
    """

    def __init__(self, tenant, financial_year: str):
        self.tenant = tenant
        self.financial_year = financial_year
        self.start_year, self.end_year = _parse_financial_year(financial_year)
        # 12 (year, month) pairs April → March
        self._months: List[Tuple[int, int]] = []
        for m in range(4, 13):
            self._months.append((self.start_year, m))
        for m in range(1, 4):
            self._months.append((self.end_year, m))

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def generate(self) -> Dict[str, Any]:
        """Return the full GSTR-9 dict."""
        # Import late to keep service decoupled
        from apps.nexus_finance.services.gstr3b_service import GSTR3BService
        from apps.nexus_finance.services.gstr_service import GSTR1Service

        monthly_3b: List[Dict[str, Any]] = []
        monthly_1: List[Dict[str, Any]] = []

        aggregate = _ZeroAggregate()

        for (y, m) in self._months:
            # 3B
            try:
                svc3b = GSTR3BService(tenant=self.tenant, year=y, month=m)
                payload = svc3b.generate()
                monthly_3b.append({"year": y, "month": m, "data": payload})
                aggregate.add_from_3b(payload)
            except Exception as exc:
                logger.exception("GSTR-3B generation failed for %s-%s: %s", y, m, exc)
                monthly_3b.append({"year": y, "month": m, "error": str(exc)})

            # GSTR-1 (reconciliation baseline)
            try:
                month_str = f"{y:04d}-{m:02d}"
                svc1 = GSTR1Service(tenant=self.tenant, month=month_str)
                invoices = svc1._get_invoices()  # noqa: SLF001 — internal helper
                cn = svc1._get_credit_notes()    # noqa: SLF001
                recon = svc1._build_reconciliation(  # noqa: SLF001
                    invoices,
                    svc1._build_b2b(invoices),  # noqa: SLF001
                    svc1._build_b2cl(invoices),  # noqa: SLF001
                    svc1._build_b2cs(invoices),  # noqa: SLF001
                    svc1._build_cdnr(cn),        # noqa: SLF001
                    svc1._build_hsn(invoices),   # noqa: SLF001
                )
                monthly_1.append({"year": y, "month": m, "recon": recon})
                aggregate.add_from_gstr1(recon)
            except Exception as exc:
                logger.exception("GSTR-1 reconciliation failed for %s-%s: %s", y, m, exc)
                monthly_1.append({"year": y, "month": m, "error": str(exc)})

        totals_3b = aggregate.totals_3b_rupees()
        totals_1 = aggregate.totals_1_rupees()
        discrepancies = self._detect_discrepancies(totals_3b, totals_1, monthly_3b, monthly_1)

        return {
            "gstin": self._get_gstin(),
            "fin_year": self.financial_year,
            "pt1_basic_dtls": {
                "gstin": self._get_gstin(),
                "fy": self.financial_year,
                "legal_name": getattr(self.tenant, 'name', ''),
                "trade_name": getattr(self.tenant, 'name', ''),
            },
            # Part II — outward supplies
            "pt2_outward": {
                "taxable_supplies_rupees": totals_3b["taxable"],
                "zero_rated_rupees": totals_3b["zero_rated"],
                "nil_exempt_rupees": totals_3b["nil_exempt"],
                "non_gst_rupees": totals_3b["non_gst"],
                "igst_rupees": totals_3b["igst"],
                "cgst_rupees": totals_3b["cgst"],
                "sgst_rupees": totals_3b["sgst"],
                "cess_rupees": totals_3b["cess"],
            },
            # Part III — ITC
            "pt3_itc": {
                "igst_rupees": totals_3b["itc_igst"],
                "cgst_rupees": totals_3b["itc_cgst"],
                "sgst_rupees": totals_3b["itc_sgst"],
                "cess_rupees": totals_3b["itc_cess"],
            },
            # Part IV — tax paid (computed from 3B net payable)
            "pt4_tax_paid": {
                "igst_rupees": totals_3b["net_igst"],
                "cgst_rupees": totals_3b["net_cgst"],
                "sgst_rupees": totals_3b["net_sgst"],
                "cess_rupees": totals_3b["net_cess"],
            },
            # Reconciliation with GSTR-1 (the raw sale invoice totals)
            "reconciliation": {
                "gstr1_invoice_value_rupees": totals_1["invoice_value"],
                "gstr1_taxable_value_rupees": totals_1["taxable_value"],
                "gstr1_tax_rupees": totals_1["total_tax"],
                "gstr3b_taxable_supplies_rupees": totals_3b["taxable"],
                "gstr3b_tax_rupees": totals_3b["igst"] + totals_3b["cgst"] + totals_3b["sgst"],
            },
            "monthly_gstr3b": monthly_3b,
            "monthly_gstr1": monthly_1,
            "_discrepancies": discrepancies,
            "_meta": {
                "schema": "GSTR-9 v1.0",
                "tolerance_rupees": DISCREPANCY_TOLERANCE_RUPEES,
                "months_aggregated": len(self._months),
            },
        }

    # ------------------------------------------------------------------
    # Internal
    # ------------------------------------------------------------------

    def _detect_discrepancies(
        self,
        totals_3b: Dict[str, float],
        totals_1: Dict[str, float],
        monthly_3b: List[Dict[str, Any]],
        monthly_1: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        """
        Flag places where the yearly GSTR-3B total disagrees with the
        sum of GSTR-1 values by more than DISCREPANCY_TOLERANCE_RUPEES.
        """
        out: List[Dict[str, Any]] = []

        def flag(code: str, msg: str, expected: float, actual: float):
            out.append({
                "code": code,
                "message": msg,
                "gstr1_value_rupees": round(expected, 2),
                "gstr3b_value_rupees": round(actual, 2),
                "delta_rupees": round(actual - expected, 2),
            })

        if abs(totals_1["taxable_value"] - totals_3b["taxable"]) > DISCREPANCY_TOLERANCE_RUPEES:
            flag(
                'TAXABLE_VALUE_MISMATCH',
                'GSTR-1 taxable value differs from GSTR-3B outward taxable supplies.',
                totals_1["taxable_value"],
                totals_3b["taxable"],
            )

        gstr3b_tax = totals_3b["igst"] + totals_3b["cgst"] + totals_3b["sgst"]
        if abs(totals_1["total_tax"] - gstr3b_tax) > DISCREPANCY_TOLERANCE_RUPEES:
            flag(
                'TOTAL_TAX_MISMATCH',
                'GSTR-1 total tax differs from GSTR-3B outward tax liability.',
                totals_1["total_tax"],
                gstr3b_tax,
            )

        # Per-month spot checks (catches single-month data quality problems)
        for row3b, row1 in zip(monthly_3b, monthly_1):
            if 'error' in row3b or 'error' in row1:
                out.append({
                    "code": "MONTH_GENERATION_ERROR",
                    "message": f"Failed to build return for {row3b.get('year')}-{row3b.get('month'):02d}",
                    "gstr3b_error": row3b.get("error"),
                    "gstr1_error": row1.get("error"),
                })
                continue

            data = row3b.get("data", {})
            recon = row1.get("recon", {})
            month_3b_taxable = float(
                data.get("sup_details", {}).get("osup_det", {}).get("txval", 0) or 0
            )
            month_1_taxable = float(recon.get("totals", {}).get("taxable_value_rupees", 0) or 0)

            if abs(month_3b_taxable - month_1_taxable) > DISCREPANCY_TOLERANCE_RUPEES:
                out.append({
                    "code": "MONTH_TAXABLE_MISMATCH",
                    "message": f"{row3b['year']}-{row3b['month']:02d}: GSTR-1 vs GSTR-3B taxable value",
                    "year": row3b["year"],
                    "month": row3b["month"],
                    "gstr1_value_rupees": round(month_1_taxable, 2),
                    "gstr3b_value_rupees": round(month_3b_taxable, 2),
                    "delta_rupees": round(month_3b_taxable - month_1_taxable, 2),
                })

        return out

    def _get_gstin(self) -> str:
        try:
            from apps.nexus_core.models import TenantSettings
            return TenantSettings.get(self.tenant, 'seller_gstin', '') or ''
        except Exception:
            return ''


class _ZeroAggregate:
    """Running totals across 12 months for GSTR-9."""

    def __init__(self):
        # GSTR-3B derived
        self.taxable = 0.0
        self.zero_rated = 0.0
        self.nil_exempt = 0.0
        self.non_gst = 0.0
        self.igst = 0.0
        self.cgst = 0.0
        self.sgst = 0.0
        self.cess = 0.0
        self.itc_igst = 0.0
        self.itc_cgst = 0.0
        self.itc_sgst = 0.0
        self.itc_cess = 0.0
        self.net_igst = 0.0
        self.net_cgst = 0.0
        self.net_sgst = 0.0
        self.net_cess = 0.0

        # GSTR-1 derived
        self.inv_value = 0.0
        self.taxable_value = 0.0
        self.total_tax = 0.0

    def add_from_3b(self, payload: Dict[str, Any]) -> None:
        sup = payload.get("sup_details", {})
        osd = sup.get("osup_det", {})
        oz = sup.get("osup_zero", {})
        nil = sup.get("osup_nil_exmp", {})
        nongst = sup.get("osup_nongst", {})

        self.taxable += float(osd.get("txval", 0) or 0)
        self.zero_rated += float(oz.get("txval", 0) or 0)
        self.nil_exempt += float(nil.get("txval", 0) or 0)
        self.non_gst += float(nongst.get("txval", 0) or 0)
        self.igst += float(osd.get("iamt", 0) or 0)
        self.cgst += float(osd.get("camt", 0) or 0)
        self.sgst += float(osd.get("samt", 0) or 0)
        self.cess += float(osd.get("csamt", 0) or 0)

        net_itc = payload.get("itc_elg", {}).get("itc_net", {})
        self.itc_igst += float(net_itc.get("iamt", 0) or 0)
        self.itc_cgst += float(net_itc.get("camt", 0) or 0)
        self.itc_sgst += float(net_itc.get("samt", 0) or 0)
        self.itc_cess += float(net_itc.get("csamt", 0) or 0)

        tx_pmt_rows = payload.get("tx_pmt", {}).get("tx_pmt", [])
        if tx_pmt_rows:
            row = tx_pmt_rows[0]
            self.net_igst += float(row.get("net_i", 0) or 0)
            self.net_cgst += float(row.get("net_c", 0) or 0)
            self.net_sgst += float(row.get("net_s", 0) or 0)
            self.net_cess += float(row.get("net_cs", 0) or 0)

    def add_from_gstr1(self, recon: Dict[str, Any]) -> None:
        totals = recon.get("totals", {}) if isinstance(recon, dict) else {}
        self.inv_value += float(totals.get("invoice_value_rupees", 0) or 0)
        self.taxable_value += float(totals.get("taxable_value_rupees", 0) or 0)
        self.total_tax += float(totals.get("total_tax_rupees", 0) or 0)

    def totals_3b_rupees(self) -> Dict[str, float]:
        return {
            "taxable": round(self.taxable, 2),
            "zero_rated": round(self.zero_rated, 2),
            "nil_exempt": round(self.nil_exempt, 2),
            "non_gst": round(self.non_gst, 2),
            "igst": round(self.igst, 2),
            "cgst": round(self.cgst, 2),
            "sgst": round(self.sgst, 2),
            "cess": round(self.cess, 2),
            "itc_igst": round(self.itc_igst, 2),
            "itc_cgst": round(self.itc_cgst, 2),
            "itc_sgst": round(self.itc_sgst, 2),
            "itc_cess": round(self.itc_cess, 2),
            "net_igst": round(self.net_igst, 2),
            "net_cgst": round(self.net_cgst, 2),
            "net_sgst": round(self.net_sgst, 2),
            "net_cess": round(self.net_cess, 2),
        }

    def totals_1_rupees(self) -> Dict[str, float]:
        return {
            "invoice_value": round(self.inv_value, 2),
            "taxable_value": round(self.taxable_value, 2),
            "total_tax": round(self.total_tax, 2),
        }
