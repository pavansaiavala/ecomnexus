"""
EWaybillService — NIC E-Waybill API integration.

Covers COMPLY-008: auto-generate e-waybill for interstate orders > ₹50,000.
Stores EWB number, valid_from, valid_until on Shipment.
"""
import logging
import os
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Optional

logger = logging.getLogger(__name__)

# ₹50,000 = 5,000,000 paise
EWB_THRESHOLD_PAISE = 5_000_000

# NIC EWB endpoints
EWB_SANDBOX_BASE_URL = "https://sandboxeinvoice.nic.in"
EWB_PRODUCTION_BASE_URL = "https://ewaybillgst.gov.in"

EWB_AUTH_ENDPOINT = "/ewaybillapi/v1.03/authenticate"
EWB_GENERATE_ENDPOINT = "/ewaybillapi/v1.03/ewayapi/GenerateEWB"
EWB_CANCEL_ENDPOINT = "/ewaybillapi/v1.03/ewayapi/CancelEWB"


@dataclass
class EWBResult:
    """Result of an e-waybill generation."""
    success: bool
    ewb_number: str = ""
    valid_from: Optional[datetime] = None
    valid_until: Optional[datetime] = None
    error_code: str = ""
    error_message: str = ""


class EWaybillService:
    """
    Service to generate e-waybills via NIC API for interstate orders > ₹50,000.

    Usage:
        svc = EWaybillService(tenant)
        if svc.is_required(order, invoice):
            result = svc.generate_ewb(shipment, order, invoice)
    """

    def __init__(self, tenant):
        self.tenant = tenant
        env = os.environ.get("GSTN_ENVIRONMENT", "sandbox").lower()
        self.is_production = env == "production"
        self.base_url = EWB_PRODUCTION_BASE_URL if self.is_production else EWB_SANDBOX_BASE_URL
        self._auth_token: Optional[str] = None

    def is_required(self, order, invoice) -> bool:
        """
        Returns True if e-waybill is required:
        - Order is interstate
        - Invoice grand_total > ₹50,000
        """
        if not getattr(invoice, 'is_interstate', False) and not getattr(order, 'is_interstate', False):
            return False
        if invoice.grand_total_paise <= EWB_THRESHOLD_PAISE:
            return False
        return True

    def generate_ewb(self, shipment, order, invoice) -> EWBResult:
        """
        Generate e-waybill for the shipment and store on the Shipment model.
        """
        try:
            payload = self._build_ewb_payload(shipment, order, invoice)
            result = self._call_nic_api(payload)

            if result.success:
                self._store_ewb_on_shipment(shipment, result)
                logger.info("EWB generated for shipment %s: %s", shipment.id, result.ewb_number)
            else:
                self._mark_ewb_failed(shipment, result.error_message)

            return result

        except Exception as exc:
            logger.exception("EWaybillService.generate_ewb failed for shipment %s: %s", shipment.id, exc)
            self._mark_ewb_failed(shipment, str(exc))
            return EWBResult(success=False, error_message=str(exc))

    def cancel_ewb(self, shipment, cancel_reason: str = "2") -> EWBResult:
        """Cancel an existing e-waybill."""
        if not shipment.ewb_number:
            return EWBResult(success=False, error_message="No EWB number to cancel")

        try:
            token = self._get_auth_token()
            payload = {
                "ewbNo": shipment.ewb_number,
                "cancelRsnCode": int(cancel_reason),
                "cancelRmrk": "Cancelled via Nexus OMS",
            }
            result = self._post(f"{self.base_url}{EWB_CANCEL_ENDPOINT}", payload, token)
            if result.success:
                shipment.ewb_status = 'CANCELLED'
                shipment.save(update_fields=['ewb_status', 'updated_at'])
            return result
        except Exception as exc:
            logger.exception("EWaybillService.cancel_ewb failed: %s", exc)
            return EWBResult(success=False, error_message=str(exc))

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    def _get_gstn_credentials(self) -> dict:
        try:
            from apps.nexus_core.models import TenantSettings
            return {
                'username': TenantSettings.get(self.tenant, 'gstn_username', ''),
                'password': TenantSettings.get(self.tenant, 'gstn_password', ''),
                'gstin': TenantSettings.get(self.tenant, 'seller_gstin', ''),
                'client_id': TenantSettings.get(self.tenant, 'gstn_client_id', ''),
                'client_secret': TenantSettings.get(self.tenant, 'gstn_client_secret', ''),
            }
        except Exception:
            return {}

    def _get_auth_token(self) -> str:
        if self._auth_token:
            return self._auth_token

        if not self.is_production:
            self._auth_token = "EWB_SANDBOX_TOKEN"
            return self._auth_token

        creds = self._get_gstn_credentials()
        if not creds.get('username'):
            raise ValueError("GSTN credentials not configured for EWB")

        import requests
        headers = {
            "client_id": creds.get('client_id', ''),
            "client_secret": creds.get('client_secret', ''),
            "gstin": creds.get('gstin', ''),
        }
        body = {
            "action": "ACCESSTOKEN",
            "username": creds['username'],
            "password": creds['password'],
            "app_key": creds.get('client_id', ''),
        }
        resp = requests.post(
            f"{self.base_url}{EWB_AUTH_ENDPOINT}",
            json=body, headers=headers, timeout=30,
        )
        resp.raise_for_status()
        self._auth_token = resp.json().get('authToken', '')
        return self._auth_token

    def _build_ewb_payload(self, shipment, order, invoice) -> dict:
        """Build NIC EWB JSON payload."""
        creds = self._get_gstn_credentials()
        gstin_seller = invoice.gstin_seller or creds.get('gstin', '')

        # Addresses
        from_addr = {}
        to_addr = {}
        if hasattr(order, 'shipping_address') and isinstance(order.shipping_address, dict):
            to_addr = order.shipping_address
        if hasattr(order, 'warehouse_address') and isinstance(order.warehouse_address, dict):
            from_addr = order.warehouse_address

        return {
            "supplyType": "O",
            "subSupplyType": "1",
            "docType": "INV",
            "docNo": invoice.number,
            "docDate": invoice.created_at.strftime("%d/%m/%Y"),
            "transactionType": 1,
            "fromGstin": gstin_seller,
            "fromTrdName": getattr(self.tenant, 'name', ''),
            "fromAddr1": from_addr.get('line1', ''),
            "fromPlace": from_addr.get('city', ''),
            "fromPincode": int(from_addr.get('pincode', 0) or 0),
            "fromStateCode": int(gstin_seller[:2] if gstin_seller else 27),
            "toGstin": invoice.gstin_buyer or "URP",
            "toTrdName": to_addr.get('name', ''),
            "toAddr1": to_addr.get('line1', ''),
            "toPlace": to_addr.get('city', ''),
            "toPincode": int(to_addr.get('pincode', 0) or 0),
            "toStateCode": int(invoice.gstin_buyer[:2] if invoice.gstin_buyer else 99),
            "totalValue": round(invoice.grand_total_paise / 100, 2),
            "cgstValue": round(invoice.cgst_paise / 100, 2),
            "sgstValue": round(invoice.sgst_paise / 100, 2),
            "igstValue": round(invoice.igst_paise / 100, 2),
            "cessValue": round(invoice.cess_paise / 100, 2),
            "transporterName": getattr(shipment, 'carrier', {}) and str(shipment.carrier),
            "transMode": "1",  # Road
            "transDistance": "100",
            "vehicleType": "R",
            "vehicleNo": "",
            "itemList": self._build_ewb_items(invoice),
        }

    def _build_ewb_items(self, invoice) -> list:
        items = []
        for item in invoice.line_items_json or []:
            items.append({
                "itemNo": len(items) + 1,
                "productName": item.get("name", "")[:100],
                "productDesc": item.get("name", "")[:100],
                "hsnCode": item.get("hsn", item.get("hsn_code", "9999")),
                "quantity": float(item.get("qty", 1)),
                "qtyUnit": item.get("uqc", "NOS"),
                "cgstRate": float(item.get("cgst_rate", 0)),
                "sgstRate": float(item.get("sgst_rate", 0)),
                "igstRate": float(item.get("tax_rate", 18)),
                "cessRate": 0,
                "taxableAmount": round(item.get("line_total", 0) / 100, 2),
            })
        return items

    def _call_nic_api(self, payload: dict) -> EWBResult:
        try:
            token = self._get_auth_token()
            return self._post(f"{self.base_url}{EWB_GENERATE_ENDPOINT}", payload, token)
        except Exception as exc:
            return EWBResult(success=False, error_message=str(exc))

    def _post(self, url: str, payload: dict, auth_token: str) -> EWBResult:
        if not self.is_production and auth_token == "EWB_SANDBOX_TOKEN":
            return self._sandbox_response(payload)

        import requests
        creds = self._get_gstn_credentials()
        headers = {
            "client_id": creds.get('client_id', ''),
            "client_secret": creds.get('client_secret', ''),
            "gstin": creds.get('gstin', ''),
            "authtoken": auth_token,
            "Content-Type": "application/json",
        }
        resp = requests.post(url, json=payload, headers=headers, timeout=30)

        if resp.status_code == 200:
            data = resp.json()
            ewb_no = str(data.get('ewayBillNo', data.get('EwbNo', '')))
            valid_from_str = data.get('ewayBillDate', data.get('EwbDt', ''))
            valid_until_str = data.get('validUpto', data.get('ValidUpto', ''))

            valid_from = self._parse_ewb_date(valid_from_str)
            valid_until = self._parse_ewb_date(valid_until_str)

            return EWBResult(
                success=True,
                ewb_number=ewb_no,
                valid_from=valid_from,
                valid_until=valid_until,
            )
        else:
            error_data = resp.json() if resp.content else {}
            return EWBResult(
                success=False,
                error_code=str(resp.status_code),
                error_message=str(error_data.get('message', resp.status_code)),
            )

    def _sandbox_response(self, payload: dict) -> EWBResult:
        """Simulate NIC sandbox response."""
        ewb_number = str(uuid.uuid4().int)[:12]
        now = datetime.now()
        valid_until = now + timedelta(days=1)  # 1-day validity for short distance

        return EWBResult(
            success=True,
            ewb_number=ewb_number,
            valid_from=now,
            valid_until=valid_until,
        )

    def _parse_ewb_date(self, date_str: str) -> Optional[datetime]:
        if not date_str:
            return None
        for fmt in ("%d/%m/%Y %I:%M:%S %p", "%Y-%m-%d %H:%M:%S", "%d/%m/%Y"):
            try:
                return datetime.strptime(date_str, fmt)
            except ValueError:
                continue
        return None

    def _store_ewb_on_shipment(self, shipment, result: EWBResult):
        from django.utils import timezone as tz
        shipment.ewb_number = result.ewb_number
        shipment.ewb_valid_from = result.valid_from
        shipment.ewb_valid_until = result.valid_until
        shipment.ewb_generated_at = tz.now()
        shipment.ewb_status = 'GENERATED'
        shipment.save(update_fields=[
            'ewb_number', 'ewb_valid_from', 'ewb_valid_until',
            'ewb_generated_at', 'ewb_status', 'updated_at',
        ])

    def _mark_ewb_failed(self, shipment, error_msg: str = ""):
        try:
            shipment.ewb_status = 'FAILED'
            shipment.save(update_fields=['ewb_status', 'updated_at'])
            logger.warning("EWB generation failed for shipment %s: %s", shipment.id, error_msg)
        except Exception as exc:
            logger.error("Failed to mark shipment %s EWB as FAILED: %s", shipment.id, exc)
