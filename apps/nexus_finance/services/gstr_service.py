"""
GSTR Service — Generate GSTR-1, GSTR-3B, HSN summary per GSTN schema.

Covers FIN-020 (GSTR-1), FIN-021 (GSTR-3B), FIN-022 (HSN summary).
"""
import io
import json
import logging
import zipfile
from collections import defaultdict
from datetime import datetime, date
from decimal import Decimal
from typing import List, Optional

logger = logging.getLogger(__name__)


def _paise_to_rupees(paise: int) -> float:
    """Convert paise to rupees, rounded to 2 decimal places."""
    return round(paise / 100, 2)


class GSTR1Service:
    """
    Generates GSTN-compliant GSTR-1 JSON files for a given month.
    Returns a ZIP containing B2B.json, B2CL.json, B2CS.json, CDNR.json, HSN.json
    plus a reconciliation report.
    """

    B2CL_THRESHOLD_PAISE = 25_000_000  # ₹2.5 lakh = 250,000 rupees = 25,000,000 paise

    def __init__(self, tenant, month: str):
        """
        :param tenant: Tenant instance
        :param month: "YYYY-MM" string e.g. "2026-04"
        """
        self.tenant = tenant
        self.month = month
        year_str, mon_str = month.split("-")
        self.year = int(year_str)
        self.month_num = int(mon_str)
        self.gstin = self._get_gstin()

    def generate_zip(self) -> bytes:
        """Generate ZIP bytes containing all GSTR-1 JSON sections."""
        invoices = self._get_invoices()
        credit_notes = self._get_credit_notes()

        b2b = self._build_b2b(invoices)
        b2cl = self._build_b2cl(invoices)
        b2cs = self._build_b2cs(invoices)
        cdnr = self._build_cdnr(credit_notes)
        hsn = self._build_hsn(invoices)
        reconciliation = self._build_reconciliation(invoices, b2b, b2cl, b2cs, cdnr, hsn)

        buf = io.BytesIO()
        with zipfile.ZipFile(buf, mode='w', compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("B2B.json", json.dumps(b2b, indent=2))
            zf.writestr("B2CL.json", json.dumps(b2cl, indent=2))
            zf.writestr("B2CS.json", json.dumps(b2cs, indent=2))
            zf.writestr("CDNR.json", json.dumps(cdnr, indent=2))
            zf.writestr("HSN.json", json.dumps(hsn, indent=2))
            zf.writestr("RECONCILIATION.json", json.dumps(reconciliation, indent=2))

        return buf.getvalue()

    # -------------------------------------------------------------------------
    # Section builders
    # -------------------------------------------------------------------------

    def _build_b2b(self, invoices) -> dict:
        """
        B2B: Invoices to registered buyers (with valid GSTIN).
        GSTN schema: { "b2b": [ { "ctin": "...", "inv": [...] } ] }
        """
        # Group by buyer GSTIN
        by_gstin = defaultdict(list)
        for inv in invoices:
            if not inv.gstin_buyer:
                continue
            if inv.is_cancelled:
                continue

            inv_entry = {
                "inum": inv.number,
                "idt": inv.created_at.strftime("%d-%m-%Y"),
                "val": _paise_to_rupees(inv.grand_total_paise),
                "pos": inv.gstin_buyer[:2] if inv.gstin_buyer else "99",
                "rchrg": "Y" if inv.reverse_charge else "N",
                "inv_typ": "R",
                "itms": self._build_b2b_items(inv),
            }
            by_gstin[inv.gstin_buyer].append(inv_entry)

        return {
            "b2b": [
                {"ctin": gstin, "inv": inv_list}
                for gstin, inv_list in by_gstin.items()
            ]
        }

    def _build_b2b_items(self, invoice) -> list:
        """Build itemised tax breakdown for B2B entry."""
        # Aggregate by HSN code + tax rate
        rate_groups = defaultdict(lambda: {"txval": 0, "iamt": 0, "camt": 0, "samt": 0, "csamt": 0})

        for item in invoice.line_items_json or []:
            rate = float(item.get("tax_rate", 18))
            key = rate
            rate_groups[key]["txval"] += item.get("line_total", 0) / 100
            rate_groups[key]["iamt"] += item.get("igst", 0) / 100
            rate_groups[key]["camt"] += item.get("cgst", 0) / 100
            rate_groups[key]["samt"] += item.get("sgst", 0) / 100
            rate_groups[key]["csamt"] += item.get("cess", 0) / 100

        return [
            {
                "num": idx + 1,
                "itm_det": {
                    "rt": rate,
                    "txval": round(vals["txval"], 2),
                    "iamt": round(vals["iamt"], 2),
                    "camt": round(vals["camt"], 2),
                    "samt": round(vals["samt"], 2),
                    "csamt": round(vals["csamt"], 2),
                },
            }
            for idx, (rate, vals) in enumerate(rate_groups.items())
        ]

    def _build_b2cl(self, invoices) -> dict:
        """
        B2CL: B2C Large — interstate invoices without buyer GSTIN > ₹2.5L.
        GSTN schema: { "b2cl": [ { "pos": "XX", "inv": [...] } ] }
        """
        by_pos = defaultdict(list)
        for inv in invoices:
            if inv.gstin_buyer:
                continue  # B2B
            if not inv.is_interstate:
                continue
            if inv.grand_total_paise <= self.B2CL_THRESHOLD_PAISE:
                continue
            if inv.is_cancelled:
                continue

            pos = self._get_pos_from_invoice(inv)
            inv_entry = {
                "inum": inv.number,
                "idt": inv.created_at.strftime("%d-%m-%Y"),
                "val": _paise_to_rupees(inv.grand_total_paise),
                "pos": pos,
                "itms": self._build_b2b_items(inv),
            }
            by_pos[pos].append(inv_entry)

        return {
            "b2cl": [
                {"pos": pos, "inv": inv_list}
                for pos, inv_list in by_pos.items()
            ]
        }

    def _build_b2cs(self, invoices) -> dict:
        """
        B2CS: B2C Small — rate-wise summary.
        Includes: intrastate B2C + interstate B2C <= ₹2.5L
        GSTN schema: { "b2cs": [ { "sply_ty": "INTRA|INTER", "pos": "XX", "typ": "OE", "rt": N, "txval": N, "iamt": N, "camt": N, "samt": N, "csamt": N } ] }
        """
        # Aggregate by (supply_type, pos, rate)
        summary = defaultdict(lambda: {"txval": 0, "iamt": 0, "camt": 0, "samt": 0, "csamt": 0})

        for inv in invoices:
            if inv.gstin_buyer:
                continue  # B2B — skip
            if inv.is_cancelled:
                continue
            if inv.is_interstate and inv.grand_total_paise > self.B2CL_THRESHOLD_PAISE:
                continue  # B2CL — skip

            supply_type = "INTER" if inv.is_interstate else "INTRA"
            pos = self._get_pos_from_invoice(inv)

            for item in inv.line_items_json or []:
                rate = float(item.get("tax_rate", 18))
                key = (supply_type, pos, rate)
                summary[key]["txval"] += item.get("line_total", 0) / 100
                summary[key]["iamt"] += item.get("igst", 0) / 100
                summary[key]["camt"] += item.get("cgst", 0) / 100
                summary[key]["samt"] += item.get("sgst", 0) / 100
                summary[key]["csamt"] += item.get("cess", 0) / 100

        return {
            "b2cs": [
                {
                    "sply_ty": sply_ty,
                    "pos": pos,
                    "typ": "OE",
                    "rt": rt,
                    "txval": round(vals["txval"], 2),
                    "iamt": round(vals["iamt"], 2),
                    "camt": round(vals["camt"], 2),
                    "samt": round(vals["samt"], 2),
                    "csamt": round(vals["csamt"], 2),
                }
                for (sply_ty, pos, rt), vals in summary.items()
            ]
        }

    def _build_cdnr(self, credit_notes) -> dict:
        """
        CDNR: Credit/Debit notes for registered buyers.
        GSTN schema: { "cdnr": [ { "ctin": "...", "nt": [...] } ] }
        """
        by_gstin = defaultdict(list)

        for cn in credit_notes:
            buyer_gstin = getattr(cn, 'gstin_buyer', '') or (
                getattr(cn, 'invoice', None) and cn.invoice.gstin_buyer
            ) or ''

            if not buyer_gstin:
                continue

            note_entry = {
                "ntty": "C",  # Credit note
                "nt_num": cn.credit_note_number if hasattr(cn, 'credit_note_number') else str(cn.id)[:16],
                "nt_dt": cn.created_at.strftime("%d-%m-%Y"),
                "val": _paise_to_rupees(cn.amount_paise if hasattr(cn, 'amount_paise') else 0),
                "pos": buyer_gstin[:2],
                "rchrg": "N",
                "inv_typ": "R",
                "itms": [],
            }

            by_gstin[buyer_gstin].append(note_entry)

        # Also handle invoices with is_cancelled=True as credit notes
        cancelled = self._get_cancelled_invoices()
        for inv in cancelled:
            if not inv.gstin_buyer:
                continue
            note_entry = {
                "ntty": "C",
                "nt_num": f"CN-{inv.number}",
                "nt_dt": inv.updated_at.strftime("%d-%m-%Y"),
                "val": _paise_to_rupees(inv.grand_total_paise),
                "pos": inv.gstin_buyer[:2],
                "rchrg": "Y" if inv.reverse_charge else "N",
                "inv_typ": "R",
                "itms": self._build_b2b_items(inv),
            }
            by_gstin[inv.gstin_buyer].append(note_entry)

        return {
            "cdnr": [
                {"ctin": gstin, "nt": note_list}
                for gstin, note_list in by_gstin.items()
            ]
        }

    def _build_hsn(self, invoices) -> dict:
        """
        HSN: HSN code-wise summary with qty, taxable value, tax, UQC.
        GSTN schema: { "hsn": { "data": [...] } }
        """
        # Aggregate by HSN code
        hsn_summary = defaultdict(lambda: {
            "qty": 0.0,
            "txval": 0.0,
            "iamt": 0.0,
            "camt": 0.0,
            "samt": 0.0,
            "csamt": 0.0,
            "uqc": "NOS",
            "rt": 0.0,
            "desc": "",
        })

        for inv in invoices:
            if inv.is_cancelled:
                continue
            for item in inv.line_items_json or []:
                hsn_code = item.get("hsn", item.get("hsn_code", "9999"))
                key = hsn_code
                hsn_summary[key]["qty"] += float(item.get("qty", 0))
                hsn_summary[key]["txval"] += item.get("line_total", 0) / 100
                hsn_summary[key]["iamt"] += item.get("igst", 0) / 100
                hsn_summary[key]["camt"] += item.get("cgst", 0) / 100
                hsn_summary[key]["samt"] += item.get("sgst", 0) / 100
                hsn_summary[key]["csamt"] += item.get("cess", 0) / 100
                hsn_summary[key]["uqc"] = item.get("uqc", "NOS")
                hsn_summary[key]["rt"] = float(item.get("tax_rate", 18))
                if not hsn_summary[key]["desc"]:
                    hsn_summary[key]["desc"] = item.get("name", "")[:100]

        data = []
        for idx, (hsn_code, vals) in enumerate(hsn_summary.items(), start=1):
            data.append({
                "num": idx,
                "hsn_sc": hsn_code,
                "desc": vals["desc"],
                "uqc": vals["uqc"],
                "qty": round(vals["qty"], 3),
                "rt": vals["rt"],
                "txval": round(vals["txval"], 2),
                "iamt": round(vals["iamt"], 2),
                "camt": round(vals["camt"], 2),
                "samt": round(vals["samt"], 2),
                "csamt": round(vals["csamt"], 2),
            })

        return {"hsn": {"data": data}}

    def _build_reconciliation(self, invoices, b2b, b2cl, b2cs, cdnr, hsn) -> dict:
        """Build a reconciliation report to verify tallies."""
        total_invoice_count = len([i for i in invoices if not i.is_cancelled])
        total_invoice_value = sum(i.grand_total_paise for i in invoices if not i.is_cancelled)
        total_taxable_value = sum(i.subtotal_paise for i in invoices if not i.is_cancelled)
        total_cgst = sum(i.cgst_paise for i in invoices if not i.is_cancelled)
        total_sgst = sum(i.sgst_paise for i in invoices if not i.is_cancelled)
        total_igst = sum(i.igst_paise for i in invoices if not i.is_cancelled)

        # HSN tally
        hsn_total_taxable = sum(row["txval"] for row in hsn["hsn"]["data"])
        hsn_total_tax = sum(
            row["iamt"] + row["camt"] + row["samt"] + row["csamt"]
            for row in hsn["hsn"]["data"]
        )

        return {
            "month": self.month,
            "gstin": self.gstin,
            "generated_at": datetime.now().isoformat(),
            "totals": {
                "invoice_count": total_invoice_count,
                "invoice_value_rupees": _paise_to_rupees(total_invoice_value),
                "taxable_value_rupees": _paise_to_rupees(total_taxable_value),
                "cgst_rupees": _paise_to_rupees(total_cgst),
                "sgst_rupees": _paise_to_rupees(total_sgst),
                "igst_rupees": _paise_to_rupees(total_igst),
                "total_tax_rupees": _paise_to_rupees(total_cgst + total_sgst + total_igst),
            },
            "b2b_count": sum(len(r["inv"]) for r in b2b.get("b2b", [])),
            "b2cl_count": sum(len(r["inv"]) for r in b2cl.get("b2cl", [])),
            "b2cs_count": len(b2cs.get("b2cs", [])),
            "cdnr_count": sum(len(r["nt"]) for r in cdnr.get("cdnr", [])),
            "hsn_line_count": len(hsn.get("hsn", {}).get("data", [])),
            "hsn_tally": {
                "total_taxable_value_rupees": round(hsn_total_taxable, 2),
                "total_tax_rupees": round(hsn_total_tax, 2),
            },
        }

    # -------------------------------------------------------------------------
    # Data fetchers
    # -------------------------------------------------------------------------

    def _get_invoices(self):
        from apps.nexus_finance.models import Invoice
        from django.db.models import Q
        import calendar

        _, last_day = calendar.monthrange(self.year, self.month_num)
        start = date(self.year, self.month_num, 1)
        end = date(self.year, self.month_num, last_day)

        return list(Invoice.objects.filter(
            tenant=self.tenant,
            created_at__date__gte=start,
            created_at__date__lte=end,
            is_deleted=False,
        ).order_by('created_at'))

    def _get_cancelled_invoices(self):
        from apps.nexus_finance.models import Invoice
        import calendar

        _, last_day = calendar.monthrange(self.year, self.month_num)
        start = date(self.year, self.month_num, 1)
        end = date(self.year, self.month_num, last_day)

        return list(Invoice.objects.filter(
            tenant=self.tenant,
            created_at__date__gte=start,
            created_at__date__lte=end,
            is_deleted=False,
            is_cancelled=True,
        ))

    def _get_credit_notes(self):
        """Get credit notes for the month."""
        try:
            from apps.nexus_payments.models import CreditNote
            import calendar
            _, last_day = calendar.monthrange(self.year, self.month_num)
            start = date(self.year, self.month_num, 1)
            end = date(self.year, self.month_num, last_day)
            return list(CreditNote.objects.filter(
                tenant=self.tenant,
                created_at__date__gte=start,
                created_at__date__lte=end,
                is_deleted=False,
            ))
        except ImportError:
            return []
        except Exception as exc:
            logger.warning("Could not fetch credit notes: %s", exc)
            return []

    def _get_gstin(self) -> str:
        try:
            from apps.nexus_core.models import TenantSettings
            return TenantSettings.get(self.tenant, 'seller_gstin', '') or ''
        except Exception:
            return ''

    def _get_pos_from_invoice(self, invoice) -> str:
        """Get Place of Supply state code (2-digit)."""
        # For interstate, use buyer's state if GSTIN available
        if invoice.gstin_buyer:
            return invoice.gstin_buyer[:2]
        # Try shipping address pincode / state
        return "99"  # Unknown


class GSTR3BService:
    """
    Generates GSTR-3B summary: outward supplies, ITC, net tax payable.
    Exports as both PDF and JSON.
    """

    def __init__(self, tenant, month: str):
        self.tenant = tenant
        self.month = month
        year_str, mon_str = month.split("-")
        self.year = int(year_str)
        self.month_num = int(mon_str)

    def generate_json(self) -> dict:
        """Generate GSTR-3B summary as dict."""
        invoices = self._get_invoices()
        return self._build_3b_summary(invoices)

    def generate_pdf_bytes(self) -> bytes:
        """Generate GSTR-3B summary as PDF."""
        summary = self.generate_json()
        return self._build_pdf(summary)

    def _build_3b_summary(self, invoices) -> dict:
        outward_taxable = 0
        outward_exempt = 0
        outward_nil_rated = 0
        outward_zero_rated = 0
        total_cgst = 0
        total_sgst = 0
        total_igst = 0
        total_cess = 0

        for inv in invoices:
            if inv.is_cancelled:
                continue
            if inv.tax_exempt:
                outward_exempt += inv.subtotal_paise
                continue
            outward_taxable += inv.subtotal_paise
            total_cgst += inv.cgst_paise
            total_sgst += inv.sgst_paise
            total_igst += inv.igst_paise
            total_cess += inv.cess_paise

        net_cgst = total_cgst  # ITC not computed here (requires purchase register)
        net_sgst = total_sgst
        net_igst = total_igst
        net_cess = total_cess

        return {
            "gstin": self._get_gstin(),
            "ret_period": f"{self.month_num:02d}{self.year}",
            "month": self.month,
            "generated_at": datetime.now().isoformat(),
            "outward_supplies": {
                "taxable_supplies_rupees": _paise_to_rupees(outward_taxable),
                "exempt_supplies_rupees": _paise_to_rupees(outward_exempt),
                "nil_rated_supplies_rupees": _paise_to_rupees(outward_nil_rated),
                "zero_rated_supplies_rupees": _paise_to_rupees(outward_zero_rated),
            },
            "tax_payable": {
                "igst_rupees": _paise_to_rupees(total_igst),
                "cgst_rupees": _paise_to_rupees(total_cgst),
                "sgst_rupees": _paise_to_rupees(total_sgst),
                "cess_rupees": _paise_to_rupees(total_cess),
                "total_rupees": _paise_to_rupees(total_igst + total_cgst + total_sgst + total_cess),
            },
            "itc_available": {
                "igst_rupees": 0,
                "cgst_rupees": 0,
                "sgst_rupees": 0,
                "cess_rupees": 0,
                "note": "ITC requires purchase register input",
            },
            "net_tax_payable": {
                "igst_rupees": _paise_to_rupees(net_igst),
                "cgst_rupees": _paise_to_rupees(net_cgst),
                "sgst_rupees": _paise_to_rupees(net_sgst),
                "cess_rupees": _paise_to_rupees(net_cess),
                "total_rupees": _paise_to_rupees(net_igst + net_cgst + net_sgst + net_cess),
            },
        }

    def _build_pdf(self, summary: dict) -> bytes:
        """Generate a PDF report from the 3B summary using ReportLab."""
        from io import BytesIO
        try:
            from reportlab.lib import colors
            from reportlab.lib.pagesizes import A4
            from reportlab.lib.styles import getSampleStyleSheet
            from reportlab.lib.units import mm
            from reportlab.platypus import (
                Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
            )
        except ImportError:
            # ReportLab not installed — return JSON as bytes
            return json.dumps(summary, indent=2).encode()

        buf = BytesIO()
        doc = SimpleDocTemplate(
            buf, pagesize=A4,
            rightMargin=15 * mm, leftMargin=15 * mm,
            topMargin=15 * mm, bottomMargin=15 * mm,
        )
        styles = getSampleStyleSheet()
        elements = []

        elements.append(Paragraph("GSTR-3B SUMMARY", styles['h1']))
        elements.append(Paragraph(f"GSTIN: {summary['gstin']}", styles['Normal']))
        elements.append(Paragraph(f"Period: {summary['month']}", styles['Normal']))
        elements.append(Paragraph(f"Generated: {summary['generated_at'][:10]}", styles['Normal']))
        elements.append(Spacer(1, 5 * mm))

        # Outward supplies table
        elements.append(Paragraph("Outward Supplies", styles['h2']))
        os_data = [["Category", "Amount (Rs.)"]]
        outward = summary["outward_supplies"]
        os_data += [
            ["Taxable Supplies", f"{outward['taxable_supplies_rupees']:.2f}"],
            ["Exempt Supplies", f"{outward['exempt_supplies_rupees']:.2f}"],
            ["Nil Rated", f"{outward['nil_rated_supplies_rupees']:.2f}"],
            ["Zero Rated", f"{outward['zero_rated_supplies_rupees']:.2f}"],
        ]
        t1 = Table(os_data, colWidths=[120 * mm, 50 * mm])
        t1.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#1A1A2E')),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
            ('FONTSIZE', (0, 0), (-1, -1), 9),
            ('PADDING', (0, 0), (-1, -1), 4),
        ]))
        elements.append(t1)
        elements.append(Spacer(1, 4 * mm))

        # Tax payable table
        elements.append(Paragraph("Net Tax Payable", styles['h2']))
        tp = summary["net_tax_payable"]
        tp_data = [["Tax Type", "Amount (Rs.)"],
                   ["IGST", f"{tp['igst_rupees']:.2f}"],
                   ["CGST", f"{tp['cgst_rupees']:.2f}"],
                   ["SGST/UTGST", f"{tp['sgst_rupees']:.2f}"],
                   ["Cess", f"{tp['cess_rupees']:.2f}"],
                   ["TOTAL", f"{tp['total_rupees']:.2f}"]]
        t2 = Table(tp_data, colWidths=[120 * mm, 50 * mm])
        t2.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#2E2E44')),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
            ('FONTNAME', (0, -1), (-1, -1), 'Helvetica-Bold'),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
            ('FONTSIZE', (0, 0), (-1, -1), 9),
            ('PADDING', (0, 0), (-1, -1), 4),
        ]))
        elements.append(t2)

        doc.build(elements)
        return buf.getvalue()

    def _get_invoices(self):
        from apps.nexus_finance.models import Invoice
        import calendar
        _, last_day = calendar.monthrange(self.year, self.month_num)
        start = date(self.year, self.month_num, 1)
        end = date(self.year, self.month_num, last_day)

        return list(Invoice.objects.filter(
            tenant=self.tenant,
            created_at__date__gte=start,
            created_at__date__lte=end,
            is_deleted=False,
        ))

    def _get_gstin(self) -> str:
        try:
            from apps.nexus_core.models import TenantSettings
            return TenantSettings.get(self.tenant, 'seller_gstin', '') or ''
        except Exception:
            return ''


class HSNSummaryService:
    """
    HSN-wise summary: code, qty, taxable value, tax, UQC.
    Covers FIN-022.
    """

    def __init__(self, tenant, month: str):
        self.tenant = tenant
        self.month = month
        year_str, mon_str = month.split("-")
        self.year = int(year_str)
        self.month_num = int(mon_str)

    def generate(self) -> list:
        """Returns list of HSN summary rows."""
        invoices = self._get_invoices()

        hsn_map = defaultdict(lambda: {
            "hsn_code": "",
            "description": "",
            "uqc": "NOS",
            "total_qty": 0.0,
            "taxable_value_rupees": 0.0,
            "igst_rupees": 0.0,
            "cgst_rupees": 0.0,
            "sgst_rupees": 0.0,
            "cess_rupees": 0.0,
            "total_tax_rupees": 0.0,
            "rate": 0.0,
        })

        for inv in invoices:
            if inv.is_cancelled:
                continue
            for item in inv.line_items_json or []:
                hsn_code = item.get("hsn", item.get("hsn_code", "9999")) or "9999"
                row = hsn_map[hsn_code]
                row["hsn_code"] = hsn_code
                if not row["description"]:
                    row["description"] = item.get("name", "")[:100]
                row["uqc"] = item.get("uqc", "NOS")
                row["total_qty"] += float(item.get("qty", 0))
                row["taxable_value_rupees"] += item.get("line_total", 0) / 100
                row["igst_rupees"] += item.get("igst", 0) / 100
                row["cgst_rupees"] += item.get("cgst", 0) / 100
                row["sgst_rupees"] += item.get("sgst", 0) / 100
                row["cess_rupees"] += item.get("cess", 0) / 100
                row["rate"] = float(item.get("tax_rate", 18))

        result = []
        for row in hsn_map.values():
            row["taxable_value_rupees"] = round(row["taxable_value_rupees"], 2)
            row["igst_rupees"] = round(row["igst_rupees"], 2)
            row["cgst_rupees"] = round(row["cgst_rupees"], 2)
            row["sgst_rupees"] = round(row["sgst_rupees"], 2)
            row["cess_rupees"] = round(row["cess_rupees"], 2)
            row["total_tax_rupees"] = round(
                row["igst_rupees"] + row["cgst_rupees"] + row["sgst_rupees"] + row["cess_rupees"],
                2,
            )
            row["total_qty"] = round(row["total_qty"], 3)
            result.append(row)

        return sorted(result, key=lambda r: r["hsn_code"])

    def _get_invoices(self):
        from apps.nexus_finance.models import Invoice
        import calendar
        _, last_day = calendar.monthrange(self.year, self.month_num)
        start = date(self.year, self.month_num, 1)
        end = date(self.year, self.month_num, last_day)

        return list(Invoice.objects.filter(
            tenant=self.tenant,
            created_at__date__gte=start,
            created_at__date__lte=end,
            is_deleted=False,
        ))
