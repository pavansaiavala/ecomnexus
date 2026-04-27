"""
E-Way Bill service — wraps the NIC GST e-way bill API v1.03.
Uses sandbox URL by default; set EWAY_BILL_BASE_URL in env for production.
Auth: GSTIN + username + password -> OTP -> auth-token (valid 6h).
Token cached in Django cache with key 'ewb_token_{gstin}'.
"""
import hashlib
import logging
import os
from datetime import date

import requests
from django.core.cache import cache
from django.utils import timezone

logger = logging.getLogger(__name__)

BASE_URL = os.environ.get(
    'EWAY_BILL_BASE_URL',
    'https://einvoice1-sandbox.nic.in/ewaybillapi/v1.03',
)
CACHE_TTL = 21000  # 5h 50m — just under the 6h token expiry


class EWayBillError(Exception):
    pass


class EWayBillService:
    def __init__(self, gstin: str, username: str, password: str):
        self.gstin = gstin
        self.username = username
        self.password = password

    def _get_token(self) -> str:
        cache_key = f'ewb_token_{self.gstin}'
        token = cache.get(cache_key)
        if token:
            return token
        # Authenticate
        pwd_hash = hashlib.sha256(self.password.encode()).hexdigest()
        resp = requests.post(
            f'{BASE_URL}/authenticate',
            json={'username': self.username, 'password': pwd_hash, 'gstin': self.gstin},
            timeout=15,
        )
        resp.raise_for_status()
        data = resp.json()
        if data.get('status') != '1':
            raise EWayBillError(f"Auth failed: {data.get('message')}")
        token = data['authToken']
        cache.set(cache_key, token, CACHE_TTL)
        return token

    def _headers(self) -> dict:
        return {
            'gstin': self.gstin,
            'authtoken': self._get_token(),
            'Content-Type': 'application/json',
        }

    def generate(self, payload: dict) -> dict:
        """Generate e-way bill. payload follows NIC GSTR-1 schema."""
        resp = requests.post(
            f'{BASE_URL}/ewayapi/genewaybill',
            json=payload,
            headers=self._headers(),
            timeout=30,
        )
        resp.raise_for_status()
        data = resp.json()
        if data.get('status') != '1':
            raise EWayBillError(data.get('message', 'Unknown error'))
        return data

    def cancel(self, ewb_number: str, reason_code: int = 1) -> dict:
        """Cancel an e-way bill.
        reason_code: 1=Duplicate, 2=Order cancelled, 3=Data entry mistake, 4=Others
        """
        resp = requests.post(
            f'{BASE_URL}/ewayapi/canEWBdetails',
            json={
                'ewbNo': ewb_number,
                'cancelRsnCode': reason_code,
                'cancelRmrk': 'Cancelled via Nexus OMS',
            },
            headers=self._headers(),
            timeout=15,
        )
        resp.raise_for_status()
        return resp.json()

    def extend_validity(
        self,
        ewb_number: str,
        vehicle_number: str,
        from_place: str,
        from_state: int,
    ) -> dict:
        resp = requests.post(
            f'{BASE_URL}/ewayapi/extendEWBvalidity',
            json={
                'ewbNo': ewb_number,
                'vehicleNo': vehicle_number,
                'fromPlace': from_place,
                'fromState': from_state,
                'transMode': '1',
                'extnRsnCode': 5,
                'extnRemarks': 'Extended via Nexus OMS',
                'consignmentStatus': 'M',
                'transitType': 'R',
            },
            headers=self._headers(),
            timeout=15,
        )
        resp.raise_for_status()
        return resp.json()


def build_ewb_payload(order, invoice_number: str, hsn_code: str = '00000000') -> dict:
    """Build NIC e-way bill payload from an Order object."""
    return {
        'supplyType': 'O',  # outward
        'subSupplyType': '1',  # supply
        'docType': 'INV',
        'docNo': invoice_number,
        'docDate': date.today().strftime('%d/%m/%Y'),
        'fromGstin': order.seller_gstin or '',
        'fromTrdName': '',
        'fromAddr1': '',
        'fromPlace': '',
        'fromPincode': 0,
        'fromStateCode': int(order.seller_state_code or 0),
        'toGstin': order.buyer_gstin or 'URP',  # URP = unregistered person
        'toTrdName': '',
        'toAddr1': '',
        'toPlace': '',
        'toPincode': 0,
        'toStateCode': int(order.buyer_state_code or 0),
        'transactionType': 1,
        'transDistance': 10,
        'transporterName': '',
        'transporterId': '',
        'transDocNo': '',
        'transMode': '1',
        'vehicleNo': '',
        'vehicleType': 'R',
        'itemList': [
            {
                'itemNo': 1,
                'productName': 'Goods',
                'productDesc': 'Goods',
                'hsnCode': hsn_code,
                'quantity': 1,
                'qtyUnit': 'NOS',
                'cgstRate': 9,
                'sgstRate': 9,
                'igstRate': 0,
                'cessRate': 0,
                'cessAdvol': 0,
                'taxableAmount': order.grand_total_paise / 100,
            }
        ],
        'totalValue': order.grand_total_paise / 100,
        'cgstValue': 0,
        'sgstValue': 0,
        'igstValue': 0,
        'cessValue': 0,
        'cessNonAdvolValue': 0,
        'totInvValue': order.grand_total_paise / 100,
    }
