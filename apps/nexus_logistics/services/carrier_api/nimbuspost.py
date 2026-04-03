import logging

import requests

from .base import BaseCarrierAdapter, CarrierAPIError

logger = logging.getLogger(__name__)


class NimbusPostAdapter(BaseCarrierAdapter):
    """
    NimbusPost API adapter.
    Docs: https://docs.nimbuspost.com/
    Rate-shopping aggregator for Indian carriers.
    """

    BASE_URL = 'https://api.nimbuspost.com/v1'

    def _get_auth_token(self) -> str:
        """Get or refresh auth token."""
        if self.carrier.api_token:
            return self.carrier.api_token

        url = f"{self.BASE_URL}/users/login"
        payload = {
            'email': self.carrier.api_key,
            'password': self.carrier.api_secret,
        }
        response = requests.post(url, json=payload)
        response.raise_for_status()
        data = response.json()

        self.carrier.api_token = data.get('data', '')
        self.carrier.save(update_fields=['api_token'])
        return self.carrier.api_token

    def _get_headers(self) -> dict:
        return {
            'Authorization': f'Bearer {self._get_auth_token()}',
            'Content-Type': 'application/json',
        }

    def generate_awb(self, shipment) -> dict:
        """Generate AWB via NimbusPost."""
        order = shipment.order
        customer = order.customer

        payload = {
            'order_number': order.order_number,
            'payment_type': 'COD' if order.is_cod else 'prepaid',
            'order_amount': order.grand_total_paise / 100,
            'consignee': {
                'name': customer.name[:50] if customer else 'Customer',
                'address': order.shipping_address.get('line1', ''),
                'address_2': order.shipping_address.get('line2', ''),
                'city': order.shipping_address.get('city', ''),
                'state': order.shipping_address.get('state', ''),
                'pincode': order.shipping_address.get('pincode', ''),
                'phone': customer.phone[:15] if customer else '9999999999',
            },
            'pickup': {
                'warehouse_name': 'Primary',
            },
            'weight': shipment.weight_declared_g / 1000,
            'length': shipment.dimensions_cm.get('l', 10),
            'breadth': shipment.dimensions_cm.get('w', 10),
            'height': shipment.dimensions_cm.get('h', 5),
        }

        url = f"{self.BASE_URL}/shipments"
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code not in [200, 201]:
            logger.error(f"NimbusPost create shipment failed: {response.text}")
            raise CarrierAPIError(f"NimbusPost API error: {response.text}")

        data = response.json()

        if not data.get('status'):
            raise CarrierAPIError(f"NimbusPost error: {data.get('message', 'Unknown error')}")

        shipment_data = data.get('data', {})
        return {
            'awb': shipment_data.get('awb_number'),
            'carrier_name': shipment_data.get('courier_name', ''),
            'label_url': shipment_data.get('label', ''),
            'response_data': data,
        }

    def cancel_shipment(self, awb: str) -> bool:
        """Cancel shipment with NimbusPost."""
        url = f"{self.BASE_URL}/shipments/cancel"
        payload = {'awb': awb}
        response = requests.post(url, json=payload, headers=self._get_headers())
        if response.status_code != 200:
            logger.error(f"NimbusPost cancel failed for AWB {awb}: {response.text}")
            return False
        return response.json().get('status', False)

    def track_shipment(self, awb: str) -> list:
        """Get tracking updates from NimbusPost."""
        url = f"{self.BASE_URL}/shipments/track/{awb}"
        response = requests.get(url, headers=self._get_headers())

        if response.status_code != 200:
            return []

        data = response.json()
        history = data.get('data', {}).get('history', [])

        events = []
        for entry in history:
            events.append({
                'event_type': self._map_status(entry.get('status', '')),
                'event_code': entry.get('status_code', ''),
                'event_description': entry.get('message', ''),
                'location': entry.get('location', ''),
                'event_timestamp': entry.get('event_time'),
                'raw_payload': entry,
            })
        return events

    def _map_status(self, np_status: str) -> str:
        status_map = {
            'pickup': 'PICKUP',
            'in_transit': 'IN_TRANSIT',
            'out_for_delivery': 'OUT_FOR_DELIVERY',
            'delivered': 'DELIVERED',
            'ndr': 'NDR',
            'rto': 'RTO',
            'rto_delivered': 'RTO_DELIVERED',
        }
        return status_map.get(np_status, 'IN_TRANSIT')

    def serviceability_check(self, pincode: str, cod: bool = False) -> dict:
        """Check serviceability via NimbusPost rate-shop."""
        url = f"{self.BASE_URL}/courier/serviceability"
        params = {
            'origin': '400001',
            'destination': pincode,
            'payment_type': 'cod' if cod else 'prepaid',
            'weight': 1,
        }
        response = requests.get(url, params=params, headers=self._get_headers())

        if response.status_code != 200:
            return {'serviceable': False}

        data = response.json()
        couriers = data.get('data', [])

        return {
            'serviceable': len(couriers) > 0,
            'cod_available': cod and len(couriers) > 0,
            'estimated_delivery_days': min(
                (c.get('estimated_days', 7) for c in couriers), default=7
            ),
            'available_couriers': len(couriers),
        }

    def create_reverse_pickup(self, return_shipment) -> dict:
        """Create reverse pickup via NimbusPost."""
        url = f"{self.BASE_URL}/shipments/reverse"
        payload = {
            'awb': return_shipment.awb,
            'pickup_address': {
                'name': return_shipment.pickup_address.get('name', ''),
                'address': return_shipment.pickup_address.get('line1', ''),
                'pincode': return_shipment.pickup_address.get('pincode', ''),
                'phone': return_shipment.pickup_address.get('phone', ''),
            },
        }
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code not in [200, 201]:
            logger.error(f"NimbusPost reverse pickup failed: {response.text}")
            raise CarrierAPIError(f"NimbusPost reverse error: {response.text}")

        data = response.json()
        return {
            'awb': data.get('data', {}).get('awb_number'),
            'label_url': data.get('data', {}).get('label', ''),
            'response_data': data,
        }
