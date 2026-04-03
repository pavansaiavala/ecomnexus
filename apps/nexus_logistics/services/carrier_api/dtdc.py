import logging

import requests

from .base import BaseCarrierAdapter, CarrierAPIError

logger = logging.getLogger(__name__)


class DTDCAdapter(BaseCarrierAdapter):
    """
    DTDC API adapter.
    Docs: https://www.dtdc.in/dtdc-api.asp
    Wide coverage across India, strong COD support.
    """

    BASE_URL = 'https://api.dtdc.com/api/v1'

    def _get_headers(self) -> dict:
        return {
            'X-API-Key': self.carrier.api_key,
            'X-Access-Token': self.carrier.api_token or '',
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        }

    def generate_awb(self, shipment) -> dict:
        """Generate AWB via DTDC."""
        order = shipment.order
        customer = order.customer

        payload = {
            'consignee': {
                'name': customer.name[:50] if customer else 'Customer',
                'address_line_1': order.shipping_address.get('line1', '')[:80],
                'address_line_2': order.shipping_address.get('line2', '')[:80],
                'city': order.shipping_address.get('city', ''),
                'state': order.shipping_address.get('state', ''),
                'pincode': order.shipping_address.get('pincode', ''),
                'phone': customer.phone[:15] if customer else '9999999999',
            },
            'reference_number': order.order_number,
            'service_type': 'PRIORITY',
            'load_type': 'NON_DOCUMENT',
            'payment_mode': 'COD' if order.is_cod else 'PREPAID',
            'cod_amount': order.grand_total_paise / 100 if order.is_cod else 0,
            'declared_value': order.grand_total_paise / 100,
            'num_pieces': 1,
            'actual_weight': shipment.weight_declared_g / 1000,
            'dimensions': {
                'length': shipment.dimensions_cm.get('l', 10),
                'width': shipment.dimensions_cm.get('w', 10),
                'height': shipment.dimensions_cm.get('h', 5),
            },
            'origin_pincode': '400001',
        }

        url = f"{self.BASE_URL}/shipments/create"
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code not in [200, 201]:
            logger.error(f"DTDC create shipment failed: {response.text}")
            raise CarrierAPIError(f"DTDC API error: {response.text}")

        data = response.json()

        if not data.get('success'):
            raise CarrierAPIError(f"DTDC error: {data.get('message', 'Unknown error')}")

        return {
            'awb': data.get('consignment_number'),
            'label_url': data.get('label_url', ''),
            'response_data': data,
        }

    def cancel_shipment(self, awb: str) -> bool:
        """Cancel shipment with DTDC."""
        url = f"{self.BASE_URL}/shipments/{awb}/cancel"
        response = requests.post(url, headers=self._get_headers())
        if response.status_code != 200:
            logger.error(f"DTDC cancel failed for AWB {awb}: {response.text}")
            return False
        return response.json().get('success', False)

    def track_shipment(self, awb: str) -> list:
        """Get tracking updates from DTDC."""
        url = f"{self.BASE_URL}/tracking/{awb}"
        response = requests.get(url, headers=self._get_headers())

        if response.status_code != 200:
            return []

        data = response.json()
        scans = data.get('tracking_details', {}).get('scans', [])

        events = []
        for scan in scans:
            events.append({
                'event_type': self._map_status(scan.get('activity', '')),
                'event_code': scan.get('status_code', ''),
                'event_description': scan.get('activity', ''),
                'location': scan.get('origin', ''),
                'event_timestamp': scan.get('date_time'),
                'raw_payload': scan,
            })
        return events

    def _map_status(self, dtdc_status: str) -> str:
        status_map = {
            'BOOKED': 'MANIFESTED',
            'PICKED UP': 'PICKUP',
            'IN TRANSIT': 'IN_TRANSIT',
            'OUT FOR DELIVERY': 'OUT_FOR_DELIVERY',
            'DELIVERED': 'DELIVERED',
            'UNDELIVERED': 'NDR',
            'RETURNED': 'RTO',
        }
        return status_map.get(dtdc_status, 'IN_TRANSIT')

    def serviceability_check(self, pincode: str, cod: bool = False) -> dict:
        """Check if DTDC services a pincode."""
        url = f"{self.BASE_URL}/serviceability/pincode/{pincode}"
        params = {'payment_mode': 'COD' if cod else 'PREPAID'}
        response = requests.get(url, params=params, headers=self._get_headers())

        if response.status_code != 200:
            return {'serviceable': False}

        data = response.json()
        is_serviceable = data.get('serviceable', False)

        return {
            'serviceable': is_serviceable,
            'cod_available': data.get('cod_available', False),
            'estimated_delivery_days': data.get('edd', 5),
        }

    def create_reverse_pickup(self, return_shipment) -> dict:
        """Create reverse pickup via DTDC."""
        url = f"{self.BASE_URL}/shipments/reverse"
        payload = {
            'original_awb': return_shipment.awb,
            'pickup_pincode': return_shipment.pickup_address.get('pincode', ''),
            'pickup_address': return_shipment.pickup_address.get('line1', ''),
            'pickup_phone': return_shipment.pickup_address.get('phone', ''),
        }
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code not in [200, 201]:
            logger.error(f"DTDC reverse pickup failed: {response.text}")
            raise CarrierAPIError(f"DTDC reverse pickup error: {response.text}")

        data = response.json()
        return {
            'awb': data.get('reverse_consignment_number'),
            'label_url': data.get('label_url', ''),
            'response_data': data,
        }
