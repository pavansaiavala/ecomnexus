"""
GSTR-3B Service — self-declared monthly summary return.

Produces the GSTN GSTR-3B JSON schema from on-platform Invoice + CreditNote
rows for a given (year, month). Section names follow the CBIC notification:

  3.1  Outward + reverse-charge inward supplies
  3.2  Inter-state supplies to unregistered / composition / UIN holders
  4    Eligible ITC
  5    Exempt, nil-rated, non-GST inward supplies
  6.1  Payment of tax

ITC (section 4) requires a purchase register; when none is available the
values fall back to zero and the output is flagged via the ``_warnings``
key so the caller can surface it.

Covers Phase 2.5 / FIN-021.
"""
from __future__ import annotations

import calendar
import logging
from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Dict, Iterable, List, Optional, Tuple

logger = logging.getLogger(__name__)


def _paise_to_rupees(paise: int) -> float:
    """paise (int) -> rupees (float, 2dp) for GSTN JSON."""
    return round(int(paise or 0) / 100, 2)


class GSTR3BService:
    """
    Build the GSTR-3B JSON for ``(tenant, year, month)``.

    Usage:
        svc = GSTR3BService(tenant, year=2026, month=4)
        payload = svc.generate()            # GSTN-shape dict
    """

    def __init__(self, tenant, year: int, month: int):
        self.tenant = tenant
        self.year = int(year)
        self.month = int(month)
        if not 1 <= self.month <= 12:
            raise ValueError(f"month must be 1..12, got {month}")
        _, last_day = calendar.monthrange(self.year, self.month)
        self._period_start = date(self.year, self.month, 1)
        self._period_end = date(self.year, self.month, last_day)
        self._warnings: List[str] = []

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def generate(self) -> Dict[str, Any]:
        """Return the full GSTR-3B dict for this period."""
        invoices = self._get_invoices()
        credit_notes = self._get_credit_notes()

        sup_details = self._build_sup_details(invoices, credit_notes)
        inter_sup = self._build_inter_sup(invoices)
        itc_elg = self._build_itc_eligible()
        inward_sup = self._build_inward_supplies()
        tx_pmt = self._build_tax_payment(sup_details, itc_elg)

        return {
            "gstin": self._get_gstin(),
            "ret_period": f"{self.month:02d}{self.year}",
            "sup_details": sup_details,
            "inter_sup": inter_sup,
            "itc_elg": itc_elg,
            "inward_sup": inward_sup,
            "tx_pmt": tx_pmt,
            "_meta": {
                "generated_at": datetime.utcnow().isoformat() + "Z",
                "period_start": self._period_start.isoformat(),
                "period_end": self._period_end.isoformat(),
                "invoice_count": len(invoices),
                "credit_note_count": len(credit_notes),
                "schema": "GSTR-3B v1.0",
            },
            "_warnings": list(self._warnings),
        }

    # ------------------------------------------------------------------
    # Section 3.1 — outward + reverse charge inward
    # ------------------------------------------------------------------

    def _build_sup_details(self, invoices, credit_notes) -> Dict[str, Any]:
        """
        Section 3.1:
          osup_det     Outward taxable supplies (other than zero-rated / nil / exempt)
          osup_zero    Outward taxable supplies (zero-rated)
          osup_nil_exmp Other outward supplies (nil rated, exempted)
          isup_rev     Inward supplies liable to reverse charge
          osup_nongst  Non-GST outward supplies
        """
        taxable_paise = 0
        cgst_paise = 0
        sgst_paise = 0
        igst_paise = 0
        cess_paise = 0

        zero_taxable_paise = 0
        zero_igst_paise = 0
        zero_cess_paise = 0

        nil_exmp_paise = 0
        nongst_paise = 0
        rev_charge_taxable_paise = 0
        rev_charge_cgst_paise = 0
        rev_charge_sgst_paise = 0
        rev_charge_igst_paise = 0
        rev_charge_cess_paise = 0

        for inv in invoices:
            if inv.is_cancelled:
                continue

            # Zero-rated: export / SEZ. Our Invoice schema doesn't flag this
            # explicitly, so we approximate: IGST applied on an invoice whose
            # buyer GSTIN starts with "97" (SEZ) or pos is outside India.
            is_zero_rated = self._is_zero_rated(inv)
            is_nil_or_exempt = bool(getattr(inv, 'tax_exempt', False))
            is_reverse = bool(getattr(inv, 'reverse_charge', False))

            if is_reverse:
                rev_charge_taxable_paise += inv.subtotal_paise
                rev_charge_cgst_paise += inv.cgst_paise
                rev_charge_sgst_paise += inv.sgst_paise
                rev_charge_igst_paise += inv.igst_paise
                rev_charge_cess_paise += inv.cess_paise
                continue

            if is_zero_rated:
                zero_taxable_paise += inv.subtotal_paise
                zero_igst_paise += inv.igst_paise
                zero_cess_paise += inv.cess_paise
                continue

            if is_nil_or_exempt:
                nil_exmp_paise += inv.subtotal_paise
                continue

            # Regular taxable supplies
            taxable_paise += inv.subtotal_paise
            cgst_paise += inv.cgst_paise
            sgst_paise += inv.sgst_paise
            igst_paise += inv.igst_paise
            cess_paise += inv.cess_paise

        # Credit notes REDUCE the outward taxable supplies (3.1(a))
        for cn in credit_notes:
            invoice = getattr(cn, 'invoice', None)
            if invoice and getattr(invoice, 'is_cancelled', False):
                continue
            taxable_paise -= cn.amount_paise
            cgst_paise -= cn.cgst_paise
            sgst_paise -= cn.sgst_paise
            igst_paise -= cn.igst_paise
            cess_paise -= cn.cess_paise

        # Clamp: GSTR-3B doesn't accept negative boxes. If credit notes
        # exceed invoices in a period, the surplus carries forward — we
        # log a warning and clamp at zero rather than emit negative JSON.
        if any(x < 0 for x in (taxable_paise, cgst_paise, sgst_paise, igst_paise, cess_paise)):
            self._warnings.append(
                "Credit notes exceed outward supplies; clamped to zero. "
                "Carry forward manually or file an amendment."
            )
            taxable_paise = max(0, taxable_paise)
            cgst_paise = max(0, cgst_paise)
            sgst_paise = max(0, sgst_paise)
            igst_paise = max(0, igst_paise)
            cess_paise = max(0, cess_paise)

        return {
            "osup_det": {
                "txval": _paise_to_rupees(taxable_paise),
                "iamt": _paise_to_rupees(igst_paise),
                "camt": _paise_to_rupees(cgst_paise),
                "samt": _paise_to_rupees(sgst_paise),
                "csamt": _paise_to_rupees(cess_paise),
            },
            "osup_zero": {
                "txval": _paise_to_rupees(zero_taxable_paise),
                "iamt": _paise_to_rupees(zero_igst_paise),
                "csamt": _paise_to_rupees(zero_cess_paise),
            },
            "osup_nil_exmp": {
                "txval": _paise_to_rupees(nil_exmp_paise),
            },
            "isup_rev": {
                "txval": _paise_to_rupees(rev_charge_taxable_paise),
                "iamt": _paise_to_rupees(rev_charge_igst_paise),
                "camt": _paise_to_rupees(rev_charge_cgst_paise),
                "samt": _paise_to_rupees(rev_charge_sgst_paise),
                "csamt": _paise_to_rupees(rev_charge_cess_paise),
            },
            "osup_nongst": {
                "txval": _paise_to_rupees(nongst_paise),
            },
        }

    # ------------------------------------------------------------------
    # Section 3.2 — interstate supplies to unregistered / composition / UIN
    # ------------------------------------------------------------------

    def _build_inter_sup(self, invoices) -> Dict[str, Any]:
        """
        GSTN 3.2 has three sub-sections: unreg (URP), comp, uin. We can
        reliably derive URP (no buyer GSTIN, interstate). Composition /
        UIN require out-of-band flags that Nexus doesn't track today —
        those are emitted as empty arrays.
        """
        by_pos_urp: Dict[str, Dict[str, int]] = defaultdict(
            lambda: {"txval": 0, "iamt": 0}
        )

        for inv in invoices:
            if inv.is_cancelled:
                continue
            if inv.gstin_buyer:
                continue  # B2B — not in 3.2
            if not inv.is_interstate:
                continue
            pos = self._pos(inv)
            by_pos_urp[pos]["txval"] += inv.subtotal_paise
            by_pos_urp[pos]["iamt"] += inv.igst_paise

        unreg_details = [
            {
                "pos": pos,
                "txval": _paise_to_rupees(vals["txval"]),
                "iamt": _paise_to_rupees(vals["iamt"]),
            }
            for pos, vals in sorted(by_pos_urp.items())
        ]

        return {
            "unreg_details": unreg_details,
            "comp_details": [],
            "uin_details": [],
        }

    # ------------------------------------------------------------------
    # Section 4 — Eligible ITC
    # ------------------------------------------------------------------

    def _build_itc_eligible(self) -> Dict[str, Any]:
        """
        Section 4 requires a purchase register or a reconciled GSTR-2B.
        We pull ITC totals from ``ITCRecord`` where status='MATCHED' for
        this period — if the table is empty we emit zeros + a warning.
        """
        totals = self._itc_totals_matched()

        zero_row = {"iamt": 0.0, "camt": 0.0, "samt": 0.0, "csamt": 0.0}
        return {
            # 4(A) ITC Available
            "itc_avl": [
                # (1) Import of goods
                {"ty": "IMPG", **zero_row},
                # (2) Import of services
                {"ty": "IMPS", **zero_row},
                # (3) Inward supplies liable to RCM
                {"ty": "ISRC", **zero_row},
                # (4) Inward supplies from ISD
                {"ty": "ISD", **zero_row},
                # (5) All other ITC
                {
                    "ty": "OTH",
                    "iamt": _paise_to_rupees(totals["igst_paise"]),
                    "camt": _paise_to_rupees(totals["cgst_paise"]),
                    "samt": _paise_to_rupees(totals["sgst_paise"]),
                    "csamt": _paise_to_rupees(totals["cess_paise"]),
                },
            ],
            # 4(B) ITC Reversed — Rule 42/43 etc (not auto-computed)
            "itc_rev": [
                {"ty": "RUL", **zero_row},
                {"ty": "OTH", **zero_row},
            ],
            # 4(C) Net ITC = A - B
            "itc_net": {
                "iamt": _paise_to_rupees(totals["igst_paise"]),
                "camt": _paise_to_rupees(totals["cgst_paise"]),
                "samt": _paise_to_rupees(totals["sgst_paise"]),
                "csamt": _paise_to_rupees(totals["cess_paise"]),
            },
            # 4(D) Ineligible ITC
            "itc_inelg": [
                {"ty": "RUL", **zero_row},
                {"ty": "OTH", **zero_row},
            ],
        }

    # ------------------------------------------------------------------
    # Section 5 — Exempt, nil-rated, non-GST inward supplies
    # ------------------------------------------------------------------

    def _build_inward_supplies(self) -> Dict[str, Any]:
        """
        Section 5 is driven by the purchase register. Without one the
        default zero-shape is returned.
        """
        return {
            "isup_details": [
                {"ty": "GST", "inter": 0.0, "intra": 0.0},
                {"ty": "NONGST", "inter": 0.0, "intra": 0.0},
            ],
        }

    # ------------------------------------------------------------------
    # Section 6.1 — tax payment
    # ------------------------------------------------------------------

    def _build_tax_payment(self, sup_details: Dict[str, Any], itc_elg: Dict[str, Any]) -> Dict[str, Any]:
        """
        Payable = outward tax; ITC can offset. This is the computed
        summary — GSTN recomputes on their side from 3.1 + 4.
        """
        osd = sup_details["osup_det"]
        rev = sup_details["isup_rev"]
        net_itc = itc_elg["itc_net"]

        igst_liab = float(osd["iamt"]) + float(rev["iamt"])
        cgst_liab = float(osd["camt"]) + float(rev["camt"])
        sgst_liab = float(osd["samt"]) + float(rev["samt"])
        cess_liab = float(osd["csamt"]) + float(rev["csamt"])

        return {
            "tx_pmt": [
                {
                    "ty": "OTH",  # Tax on outward & reverse charge
                    "tx_i": round(igst_liab, 2),
                    "tx_c": round(cgst_liab, 2),
                    "tx_s": round(sgst_liab, 2),
                    "tx_cs": round(cess_liab, 2),
                    "itc_i": float(net_itc["iamt"]),
                    "itc_c": float(net_itc["camt"]),
                    "itc_s": float(net_itc["samt"]),
                    "itc_cs": float(net_itc["csamt"]),
                    "net_i": round(max(0, igst_liab - float(net_itc["iamt"])), 2),
                    "net_c": round(max(0, cgst_liab - float(net_itc["camt"])), 2),
                    "net_s": round(max(0, sgst_liab - float(net_itc["samt"])), 2),
                    "net_cs": round(max(0, cess_liab - float(net_itc["csamt"])), 2),
                }
            ]
        }

    # ------------------------------------------------------------------
    # Data fetchers / helpers
    # ------------------------------------------------------------------

    def _get_invoices(self) -> List[Any]:
        from apps.nexus_finance.models import Invoice
        return list(
            Invoice.objects.filter(
                tenant=self.tenant,
                created_at__date__gte=self._period_start,
                created_at__date__lte=self._period_end,
                is_deleted=False,
            ).order_by('created_at')
        )

    def _get_credit_notes(self) -> List[Any]:
        try:
            from apps.nexus_finance.models import CreditNote
        except ImportError:
            return []
        return list(
            CreditNote.objects.filter(
                tenant=self.tenant,
                created_at__date__gte=self._period_start,
                created_at__date__lte=self._period_end,
                is_deleted=False,
            ).order_by('created_at')
        )

    def _itc_totals_matched(self) -> Dict[str, int]:
        """Sum ITC components from MATCHED ITCRecord rows in this period."""
        zeros = {"igst_paise": 0, "cgst_paise": 0, "sgst_paise": 0, "cess_paise": 0}
        try:
            from django.db.models import Sum
            from apps.nexus_finance.models import ITCRecord
        except ImportError:
            self._warnings.append(
                "ITCRecord model not available — section 4 ITC values defaulted to zero."
            )
            return zeros

        agg = ITCRecord.objects.filter(
            tenant=self.tenant,
            status='MATCHED',
            period_year=self.year,
            period_month=self.month,
            is_deleted=False,
        ).aggregate(
            igst=Sum('igst_paise'),
            cgst=Sum('cgst_paise'),
            sgst=Sum('sgst_paise'),
            cess=Sum('cess_paise'),
        )
        if not any(agg.values()):
            self._warnings.append(
                "No MATCHED ITCRecord rows for this period — section 4 defaulted to zero."
            )
        return {
            "igst_paise": int(agg.get('igst') or 0),
            "cgst_paise": int(agg.get('cgst') or 0),
            "sgst_paise": int(agg.get('sgst') or 0),
            "cess_paise": int(agg.get('cess') or 0),
        }

    def _get_gstin(self) -> str:
        try:
            from apps.nexus_core.models import TenantSettings
            return TenantSettings.get(self.tenant, 'seller_gstin', '') or ''
        except Exception:
            return ''

    def _pos(self, invoice) -> str:
        if invoice.gstin_buyer:
            return invoice.gstin_buyer[:2]
        return "99"

    def _is_zero_rated(self, invoice) -> bool:
        """
        Heuristic: SEZ (GSTIN state-code 97) or explicit zero-rated flag.
        Our Invoice model doesn't track "export" yet — callers can extend
        by adding a ``is_export`` bool later.
        """
        if getattr(invoice, 'is_export', False):
            return True
        if invoice.gstin_buyer and invoice.gstin_buyer[:2] == '97':
            return True
        return False
