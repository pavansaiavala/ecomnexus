import logging

import requests

from .base import BaseCarrierAdapter, CarrierAPIError

logger = logging.getLogger(__name__)


class BlueDartAdapter(BaseCarrierAdapter):
    """
    BlueDart API adapter.
    Docs: https://www.bluedart.com/web-services-api
    Premium Indian carrier, strong in metro/urban areas, non-COD focus.
    """

    BASE_URL = 'https://api.bluedart.com/servlet/RoutingServlet'

    def _get_headers(self) -> dict:
        creds = self.carrier.api_credentials_encrypted or {}
        return {
            'Authorization': f'Basic {creds.get("auth_token", self.carrier.api_key)}',
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'X-IBM-Client-Id': creds.get('client_id', ''),
        }

    def generate_awb(self, shipment) -> dict:
        """Generate AWB via BlueDart."""
        order = shipment.order
        customer = order.customer

        payload = {
            'Request': {
                'Consignee': {
                    'ConsigneeName': customer.name[:50] if customer else 'Customer',
                    'ConsigneeAddress1': order.shipping_address.get('line1', '')[:50],
                    'ConsigneeAddress2': order.shipping_address.get('line2', '')[:50],
                    'ConsigneePincode': order.shipping_address.get('pincode', ''),
                    'ConsigneeMobile': customer.phone[:15] if customer else '9999999999',
                },
                'Services': {
                    'ActualWeight': shipment.weight_declared_g / 1000,
                    'ProductCode': 'A',  # Air
                    'SubProductCode': 'P',  # Prepaid
                    'CreditReferenceNo': order.order_number,
                    'Dimensions': {
                        'Length': shipment.dimensions_cm.get('l', 10),
                        'Breadth': shipment.dimensions_cm.get('w', 10),
                        'Height': shipment.dimensions_cm.get('h', 5),
                    },
                },
                'Shipper': {
                    'OriginArea': 'BOM',
                    'CustomerCode': self.carrier.api_key,
                },
            },
        }

        url = f"{self.BASE_URL}/GenerateWaybill"
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code != 200:
            logger.error(f"BlueDart AWB generation failed: {response.text}")
            raise CarrierAPIError(f"BlueDart API error: {response.text}")

        data = response.json()
        gen_output = data.get('GenerateWaybillResult', {})

        if gen_output.get('IsError'):
            raise CarrierAPIError(f"BlueDart error: {gen_output.get('StatusMessage')}")

        return {
            'awb': gen_output.get('AWBNo'),
            'label_url': gen_output.get('LabelUrl', ''),
            'response_data': data,
        }

    def cancel_shipment(self, awb: str) -> bool:
        """Cancel shipment with BlueDart."""
        url = f"{self.BASE_URL}/CancelWaybill"
        payload = {'AWBNo': awb, 'CustomerCode': self.carrier.api_key}
        response = requests.post(url, json=payload, headers=self._get_headers())
        if response.status_code != 200:
            logger.error(f"BlueDart cancel failed for AWB {awb}: {response.text}")
            return False
        return response.json().get('CancelWaybillResult', {}).get('Status') == 'Success'

    def track_shipment(self, awb: str) -> list:
        """Get tracking updates from BlueDart."""
        url = f"{self.BASE_URL}/TrackingDetails"
        params = {'handler': 'tnt', 'action': 'cuabordetail', 'awb': awb}
        response = requests.get(url, params=params, headers=self._get_headers())

        if response.status_code != 200:
            return []

        data = response.json()
        scans = data.get('TrackingResult', {}).get('Scans', [])

        events = []
        for scan in scans:
            events.append({
                'event_type': self._map_status(scan.get('ScanType', '')),
                'event_code': scan.get('ScanCode', ''),
                'event_description': scan.get('ScanDescription', ''),
                'location': scan.get('ScanLocation', ''),
                'event_timestamp': scan.get('ScanDateTime'),
                'raw_payload': scan,
            })
        return events

    def _map_status(self, bd_status: str) -> str:
        status_map = {
            'PICKED UP': 'PICKUP',
            'IN TRANSIT': 'IN_TRANSIT',
            'OUT FOR DELIVERY': 'OUT_FOR_DELIVERY',
            'DELIVERED': 'DELIVERED',
            'NOT DELIVERED': 'NDR',
            'RETURN TO ORIGIN': 'RTO',
        }
        return status_map.get(bd_status, 'IN_TRANSIT')

    def serviceability_check(self, pincode: str, cod: bool = False) -> dict:
        """Check if BlueDart services a pincode."""
        url = f"{self.BASE_URL}/GetServicesforPincode"
        params = {'pinCode': pincode, 'profile': self.carrier.api_key}
        response = requests.get(url, params=params, headers=self._get_headers())

        if response.status_code != 200:
            return {'serviceable': False}

        data = response.json()
        result = data.get('GetServicesforPincodeResult', {})
        is_serviceable = result.get('ApexInbound') == 'Yes'

        return {
            'serviceable': is_serviceable,
            'cod_available': False,  # BlueDart primarily non-COD
            'estimated_delivery_days': 3,
        }

    def create_reverse_pickup(self, return_shipment) -> dict:
        """Create reverse pickup via BlueDart."""
        url = f"{self.BASE_URL}/RegisterPickup"
        payload = {
            'Request': {
                'AWBNo': return_shipment.awb,
                'PickupDate': return_shipment.pickup_date.strftime('%d-%b-%Y'),
                'PickupTime': '1400',
                'CustomerCode': self.carrier.api_key,
            }
        }
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code != 200:
            logger.error(f"BlueDart reverse pickup failed: {response.text}")
            raise CarrierAPIError(f"BlueDart reverse pickup error: {response.text}")

        data = response.json()
        return {
            'awb': data.get('PickupResult', {}).get('AWBNo'),
            'pickup_token': data.get('PickupResult', {}).get('TokenNo'),
            'label_url': '',
            'response_data': data,
        }
