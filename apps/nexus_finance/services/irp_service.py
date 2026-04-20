"""
IRPService — GSTN Invoice Registration Portal integration.

Covers FIN-008: e-invoice IRN generation, QR code, acknowledgment.
Toggle between sandbox and production via GSTN_ENVIRONMENT env var.
"""
import hashlib
import json
import logging
import os
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional

from django.utils import timezone

logger = logging.getLogger(__name__)

# Turnover threshold for mandatory e-invoicing: ₹5 crore = 50,000,000 paise
EINVOICE_TURNOVER_THRESHOLD_PAISE = 50_000_000

# GSTN IRP endpoints
IRP_SANDBOX_BASE_URL = "https://einv-apisandbox.nic.in"
IRP_PRODUCTION_BASE_URL = "https://einvoiceapi.nic.in"

IRP_AUTH_ENDPOINT = "/eivital/v1.04/Auth"
IRP_IRN_ENDPOINT = "/eicore/v1.03/Invoice"


@dataclass
class IRNResult:
    """Result of an IRP submission."""
    success: bool
    irn: str = ""
    ack_no: str = ""
    ack_date: str = ""
    signed_qr_code: str = ""
    signed_invoice: str = ""
    error_code: str = ""
    error_message: str = ""


class IRPService:
    """
    Service to submit invoices to GSTN IRP (Invoice Registration Portal).

    Usage:
        svc = IRPService(tenant)
        result = svc.submit_invoice(invoice)
        if result.success:
            invoice.irn = result.irn
            invoice.ack_no = result.ack_no
            ...
    """

    def __init__(self, tenant):
        self.tenant = tenant
        env = os.environ.get("GSTN_ENVIRONMENT", "sandbox").lower()
        self.is_production = env == "production"
        self.base_url = IRP_PRODUCTION_BASE_URL if self.is_production else IRP_SANDBOX_BASE_URL
        self._auth_token: Optional[str] = None

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def is_applicable(self) -> bool:
        """Returns True if tenant turnover exceeds ₹5cr threshold."""
        annual_turnover = self._get_tenant_turnover_paise()
        return annual_turnover > EINVOICE_TURNOVER_THRESHOLD_PAISE

    def submit_invoice(self, invoice) -> IRNResult:
        """
        Submit invoice to GSTN IRP. Stores IRN, ack_no, ack_date, signed_qr_code on success.
        On failure, marks invoice status=PENDING_IRN and queues Celery retry.
        """
        if not self.is_applicable():
            logger.info(
                "Tenant %s below ₹5cr turnover threshold — skipping e-invoice for invoice %s",
                self.tenant.id, invoice.id,
            )
            return IRNResult(success=False, error_message="Not applicable: turnover < ₹5cr")

        try:
            payload = self._build_irn_payload(invoice)
            result = self._call_irp(payload)

            if result.success:
                self._store_irn_on_invoice(invoice, result)
                logger.info("IRN generated for invoice %s: %s", invoice.id, result.irn)
            else:
                self._mark_pending_irn(invoice, result.error_message)
                self._queue_retry(invoice)

            return result

        except Exception as exc:
            logger.exception("IRPService.submit_invoice failed for invoice %s: %s", invoice.id, exc)
            self._mark_pending_irn(invoice, str(exc))
            self._queue_retry(invoice)
            return IRNResult(success=False, error_message=str(exc))

    def cancel_irn(self, invoice, cancel_reason: str = "1") -> IRNResult:
        """Cancel an already-generated IRN."""
        if not invoice.irn:
            return IRNResult(success=False, error_message="No IRN to cancel")

        try:
            token = self._get_auth_token()
            payload = {
                "Irn": invoice.irn,
                "CnlRsn": cancel_reason,
                "CnlRem": f"Cancelled via Nexus OMS",
            }
            result = self._post(f"{self.base_url}/eicore/v1.03/Invoice/Cancel", payload, token)
            return result
        except Exception as exc:
            logger.exception("IRPService.cancel_irn failed: %s", exc)
            return IRNResult(success=False, error_message=str(exc))

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    def _get_tenant_turnover_paise(self) -> int:
        """
        Returns tenant annual turnover in paise.
        Priority: TenantSettings key → Tenant.annual_turnover_paise attribute → trailing 12m invoices.
        """
        try:
            from apps.nexus_core.models import TenantSettings
            turnover = TenantSettings.get(self.tenant, 'annual_turnover_paise', 0)
            if turnover:
                return int(turnover)
        except Exception:
            pass

        if hasattr(self.tenant, 'annual_turnover_paise') and self.tenant.annual_turnover_paise:
            return int(self.tenant.annual_turnover_paise)

        # Fallback: compute from trailing 12 months of non-cancelled invoices.
        # Invoice has no `issue_date` or `status` field — use `created_at` and
        # `is_cancelled=False` which are actually present on the model.
        try:
            from datetime import timedelta
            from django.db.models import Sum
            from django.utils import timezone
            from apps.nexus_finance.models import Invoice
            cutoff = timezone.now() - timedelta(days=365)
            total = Invoice.objects.filter(
                tenant=self.tenant,
                created_at__gte=cutoff,
                is_cancelled=False,
            ).aggregate(total=Sum('grand_total_paise'))['total'] or 0
            return int(total)
        except Exception:
            pass

        return 0

    def _get_gstn_credentials(self):
        """Read GSTN credentials from TenantSettings (encrypted at rest)."""
        try:
            from apps.nexus_core.models import TenantSettings
            api_key = TenantSettings.get(self.tenant, 'gstn_api_key', '')
            username = TenantSettings.get(self.tenant, 'gstn_username', '')
            password = TenantSettings.get(self.tenant, 'gstn_password', '')
            gstin = TenantSettings.get(self.tenant, 'seller_gstin', '')
            client_id = TenantSettings.get(self.tenant, 'gstn_client_id', '')
            client_secret = TenantSettings.get(self.tenant, 'gstn_client_secret', '')
            return {
                'api_key': api_key,
                'username': username,
                'password': password,
                'gstin': gstin,
                'client_id': client_id,
                'client_secret': client_secret,
            }
        except Exception as exc:
            logger.error("Failed to read GSTN credentials: %s", exc)
            return {}

    def _get_auth_token(self) -> str:
        """Obtain OAuth/auth token from GSTN IRP. Cached in memory for session."""
        if self._auth_token:
            return self._auth_token

        creds = self._get_gstn_credentials()
        if not creds.get('username'):
            # Sandbox: return a dummy token
            if not self.is_production:
                self._auth_token = "SANDBOX_TOKEN"
                return self._auth_token
            raise ValueError("GSTN credentials not configured")

        try:
            import requests
            headers = {
                "client_id": creds.get('client_id', ''),
                "client_secret": creds.get('client_secret', ''),
                "gstin": creds.get('gstin', ''),
                "Content-Type": "application/json",
            }
            body = {
                "UserName": creds['username'],
                "Password": creds['password'],
                "AppKey": creds.get('api_key', ''),
                "ForceRefreshAccessToken": True,
            }
            resp = requests.post(
                f"{self.base_url}{IRP_AUTH_ENDPOINT}",
                json=body,
                headers=headers,
                timeout=30,
            )
            resp.raise_for_status()
            data = resp.json()
            self._auth_token = data.get('AuthToken') or data.get('data', {}).get('AuthToken', '')
            return self._auth_token
        except Exception as exc:
            if not self.is_production:
                # Sandbox fallback
                self._auth_token = "SANDBOX_TOKEN"
                return self._auth_token
            raise

    def _build_irn_payload(self, invoice) -> dict:
        """Build the JSON payload per GSTN e-invoice schema v1.03."""
        creds = self._get_gstn_credentials()
        gstin_seller = invoice.gstin_seller or creds.get('gstin', '')

        # Build line items
        item_list = []
        for idx, item in enumerate(invoice.line_items_json or [], start=1):
            item_list.append({
                "SlNo": str(idx),
                "PrdDesc": item.get("name", "")[:300],
                "IsServc": "N",
                "HsnCd": item.get("hsn", item.get("hsn_code", "9999")),
                "Qty": float(item.get("qty", 1)),
                "Unit": item.get("uqc", "NOS"),
                "UnitPrice": round(item.get("unit_price", 0) / 100, 2),
                "TotAmt": round(item.get("line_total", 0) / 100, 2),
                "Discount": 0,
                "AssAmt": round(item.get("line_total", 0) / 100, 2),
                "GstRt": float(item.get("tax_rate", 18)),
                "IgstAmt": round(item.get("igst", 0) / 100, 2),
                "CgstAmt": round(item.get("cgst", 0) / 100, 2),
                "SgstAmt": round(item.get("sgst", 0) / 100, 2),
                "CesRt": 0,
                "CesAmt": 0,
                "TotItemVal": round(
                    (item.get("line_total", 0) + item.get("igst", 0) +
                     item.get("cgst", 0) + item.get("sgst", 0)) / 100, 2
                ),
            })

        payload = {
            "Version": "1.1",
            "TranDtls": {
                "TaxSch": "GST",
                "SupTyp": "B2B" if invoice.gstin_buyer else "B2C",
                "RegRev": "N",
                "EcmGstin": None,
                "IgstOnIntra": "N",
            },
            "DocDtls": {
                "Typ": "INV",
                "No": invoice.number,
                "Dt": invoice.created_at.strftime("%d/%m/%Y"),
            },
            "SellerDtls": {
                "Gstin": gstin_seller,
                "LglNm": getattr(self.tenant, 'name', ''),
                "TrdNm": getattr(self.tenant, 'name', ''),
                "Addr1": "",
                "Loc": "",
                "Pin": 0,
                "Stcd": gstin_seller[:2] if gstin_seller else "27",
                "Ph": "",
                "Em": "",
            },
            "BuyerDtls": {
                "Gstin": invoice.gstin_buyer or "URP",
                "LglNm": "",
                "TrdNm": "",
                "Pos": invoice.gstin_buyer[:2] if invoice.gstin_buyer else "99",
                "Addr1": "",
                "Loc": "",
                "Pin": 0,
                "Stcd": invoice.gstin_buyer[:2] if invoice.gstin_buyer else "99",
                "Ph": "",
                "Em": "",
            },
            "ValDtls": {
                "AssVal": round(invoice.subtotal_paise / 100, 2),
                "CgstVal": round(invoice.cgst_paise / 100, 2),
                "SgstVal": round(invoice.sgst_paise / 100, 2),
                "IgstVal": round(invoice.igst_paise / 100, 2),
                "CesVal": round(invoice.cess_paise / 100, 2),
                "Discount": round(invoice.discount_paise / 100, 2),
                "OthChrg": round(invoice.shipping_paise / 100, 2),
                "TotInvVal": round(invoice.grand_total_paise / 100, 2),
            },
            "ItemList": item_list,
        }

        return payload

    def _call_irp(self, payload: dict) -> IRNResult:
        """POST payload to GSTN IRP and return result."""
        try:
            import requests
            token = self._get_auth_token()
            return self._post(f"{self.base_url}{IRP_IRN_ENDPOINT}", payload, token)
        except Exception as exc:
            logger.error("IRP API call failed: %s", exc)
            return IRNResult(success=False, error_message=str(exc))

    def _post(self, url: str, payload: dict, auth_token: str) -> IRNResult:
        """Send a POST request to IRP URL."""
        # In sandbox mode with dummy token, simulate a successful response
        if not self.is_production and auth_token == "SANDBOX_TOKEN":
            return self._sandbox_response(payload)

        import requests
        creds = self._get_gstn_credentials()
        headers = {
            "client_id": creds.get('client_id', ''),
            "client_secret": creds.get('client_secret', ''),
            "gstin": creds.get('gstin', ''),
            "user_name": creds.get('username', ''),
            "AuthToken": auth_token,
            "Content-Type": "application/json",
        }

        resp = requests.post(url, json=payload, headers=headers, timeout=30)

        if resp.status_code == 200:
            data = resp.json()
            # GSTN success response structure
            info = data.get('InfoDtls', [{}])
            if info and isinstance(info, list):
                info = info[0]
            return IRNResult(
                success=True,
                irn=info.get('Irn', data.get('Irn', '')),
                ack_no=str(info.get('AckNo', data.get('AckNo', ''))),
                ack_date=str(info.get('AckDt', data.get('AckDt', ''))),
                signed_qr_code=info.get('SignedQRCode', data.get('SignedQRCode', '')),
                signed_invoice=info.get('SignedInvoice', data.get('SignedInvoice', '')),
            )
        else:
            error_data = resp.json() if resp.content else {}
            error_msg = error_data.get('message') or error_data.get('ErrorDetails', str(resp.status_code))
            return IRNResult(
                success=False,
                error_code=str(resp.status_code),
                error_message=str(error_msg),
            )

    def _sandbox_response(self, payload: dict) -> IRNResult:
        """Simulate a GSTN sandbox response for testing."""
        doc_no = payload.get("DocDtls", {}).get("No", "INV-TEST")
        doc_dt = payload.get("DocDtls", {}).get("Dt", "01/01/2026")
        seller_gstin = payload.get("SellerDtls", {}).get("Gstin", "")

        # Generate deterministic IRN using SHA256 (mirrors GSTN's algorithm)
        irn_data = f"{seller_gstin}{doc_no}{doc_dt}"
        irn = hashlib.sha256(irn_data.encode()).hexdigest()

        ack_no = str(uuid.uuid4().int)[:13]
        ack_date = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        # Build a mock QR code string
        qr_data = json.dumps({
            "SellerGstin": seller_gstin,
            "DocNo": doc_no,
            "DocDt": doc_dt,
            "IRN": irn,
            "AckNo": ack_no,
        })

        return IRNResult(
            success=True,
            irn=irn,
            ack_no=ack_no,
            ack_date=ack_date,
            signed_qr_code=qr_data,
            signed_invoice="SANDBOX_SIGNED_INVOICE",
        )

    def _store_irn_on_invoice(self, invoice, result: IRNResult):
        """Persist IRN data on the Invoice model."""
        update_fields = []

        if hasattr(invoice, 'irn'):
            invoice.irn = result.irn
            update_fields.append('irn')

        if hasattr(invoice, 'ack_no'):
            invoice.ack_no = result.ack_no
            update_fields.append('ack_no')

        if hasattr(invoice, 'ack_date'):
            invoice.ack_date = result.ack_date
            update_fields.append('ack_date')

        if hasattr(invoice, 'signed_qr_code'):
            invoice.signed_qr_code = result.signed_qr_code
            update_fields.append('signed_qr_code')

        if hasattr(invoice, 'signed_invoice'):
            invoice.signed_invoice = result.signed_invoice
            update_fields.append('signed_invoice')

        if hasattr(invoice, 'irn_status'):
            invoice.irn_status = 'GENERATED'
            update_fields.append('irn_status')

        update_fields.append('updated_at')

        if update_fields:
            invoice.save(update_fields=update_fields)

    def _mark_pending_irn(self, invoice, error_msg: str = ""):
        """Mark invoice as PENDING_IRN after IRP failure."""
        try:
            if hasattr(invoice, 'irn_status'):
                invoice.irn_status = 'PENDING_IRN'
                invoice.save(update_fields=['irn_status', 'updated_at'])
                logger.warning(
                    "Invoice %s marked PENDING_IRN: %s", invoice.id, error_msg
                )
        except Exception as exc:
            logger.error("Failed to mark invoice %s as PENDING_IRN: %s", invoice.id, exc)

    def _queue_retry(self, invoice):
        """Queue Celery retry task for IRP submission using the
        exponential backoff schedule (60s → 120 → 240 → 480 → 960 → 1800s).
        """
        try:
            from apps.nexus_finance.tasks import (
                IRN_RETRY_BACKOFF_SCHEDULE,
                retry_irn_submission,
            )
            retry_irn_submission.apply_async(
                args=[str(invoice.tenant_id), str(invoice.id)],
                countdown=IRN_RETRY_BACKOFF_SCHEDULE[0],  # 60s first retry
            )
        except Exception as exc:
            logger.error("Failed to queue IRN retry for invoice %s: %s", invoice.id, exc)
