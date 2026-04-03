import logging

import requests

from .base import BaseCarrierAdapter, CarrierAPIError

logger = logging.getLogger(__name__)


class ShadowfaxAdapter(BaseCarrierAdapter):
    """
    Shadowfax API adapter.
    Docs: https://docs.shadowfax.in/
    Same-day and hyperlocal delivery in Indian metros.
    """

    BASE_URL = 'https://api.shadowfax.in/v3'

    def _get_headers(self) -> dict:
        return {
            'Authorization': f'Token {self.carrier.api_token or self.carrier.api_key}',
            'Content-Type': 'application/json',
        }

    def generate_awb(self, shipment) -> dict:
        """Generate AWB via Shadowfax."""
        order = shipment.order
        customer = order.customer

        payload = {
            'client_order_id': order.order_number,
            'service_type': 'SAMEDAY',
            'pickup_details': {
                'store_code': 'PRIMARY',
                'contact_number': '9999999999',
            },
            'drop_details': {
                'name': customer.name[:50] if customer else 'Customer',
                'mobile_number': customer.phone[:15] if customer else '9999999999',
                'address': order.shipping_address.get('line1', ''),
                'address_2': order.shipping_address.get('line2', ''),
                'city': order.shipping_address.get('city', ''),
                'state': order.shipping_address.get('state', ''),
                'pincode': order.shipping_address.get('pincode', ''),
            },
            'payment_mode': 'COD' if order.is_cod else 'PREPAID',
            'collect_amount': order.grand_total_paise / 100 if order.is_cod else 0,
            'order_value': order.grand_total_paise / 100,
            'weight_in_gms': shipment.weight_declared_g,
            'dimensions': {
                'length': shipment.dimensions_cm.get('l', 10),
                'breadth': shipment.dimensions_cm.get('w', 10),
                'height': shipment.dimensions_cm.get('h', 5),
            },
        }

        url = f"{self.BASE_URL}/orders/create"
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code not in [200, 201]:
            logger.error(f"Shadowfax create order failed: {response.text}")
            raise CarrierAPIError(f"Shadowfax API error: {response.text}")

        data = response.json()

        if data.get('error'):
            raise CarrierAPIError(f"Shadowfax error: {data.get('message')}")

        return {
            'awb': data.get('awb_number'),
            'sf_order_id': data.get('sf_order_id'),
            'label_url': data.get('label_url', ''),
            'response_data': data,
        }

    def cancel_shipment(self, awb: str) -> bool:
        """Cancel shipment with Shadowfax."""
        url = f"{self.BASE_URL}/orders/{awb}/cancel"
        response = requests.post(url, headers=self._get_headers())
        if response.status_code != 200:
            logger.error(f"Shadowfax cancel failed for AWB {awb}: {response.text}")
            return False
        return not response.json().get('error', True)

    def track_shipment(self, awb: str) -> list:
        """Get tracking updates from Shadowfax."""
        url = f"{self.BASE_URL}/orders/{awb}/track"
        response = requests.get(url, headers=self._get_headers())

        if response.status_code != 200:
            return []

        data = response.json()
        tracking = data.get('tracking_details', [])

        events = []
        for entry in tracking:
            events.append({
                'event_type': self._map_status(entry.get('status', '')),
                'event_code': entry.get('status_code', ''),
                'event_description': entry.get('remarks', ''),
                'location': entry.get('city', ''),
                'event_timestamp': entry.get('timestamp'),
                'raw_payload': entry,
            })
        return events

    def _map_status(self, sf_status: str) -> str:
        status_map = {
            'ALLOTTED': 'MANIFESTED',
            'DISPATCHED': 'PICKUP',
            'IN_TRANSIT': 'IN_TRANSIT',
            'OUT_FOR_DELIVERY': 'OUT_FOR_DELIVERY',
            'DELIVERED': 'DELIVERED',
            'NOT_DELIVERED': 'NDR',
            'RTO': 'RTO',
        }
        return status_map.get(sf_status, 'IN_TRANSIT')

    def serviceability_check(self, pincode: str, cod: bool = False) -> dict:
        """Check if Shadowfax services a pincode."""
        url = f"{self.BASE_URL}/serviceability"
        params = {
            'pickup_pincode': '400001',
            'drop_pincode': pincode,
            'service_type': 'SAMEDAY',
        }
        response = requests.get(url, params=params, headers=self._get_headers())

        if response.status_code != 200:
            return {'serviceable': False}

        data = response.json()
        is_serviceable = data.get('serviceable', False)

        return {
            'serviceable': is_serviceable,
            'cod_available': cod and data.get('cod_serviceable', False),
            'estimated_delivery_days': 1 if is_serviceable else None,
            'same_day': is_serviceable,
        }

    def create_reverse_pickup(self, return_shipment) -> dict:
        """Create reverse pickup via Shadowfax."""
        url = f"{self.BASE_URL}/orders/reverse/create"
        payload = {
            'original_awb': return_shipment.awb,
            'pickup_details': {
                'name': return_shipment.pickup_address.get('name', ''),
                'mobile_number': return_shipment.pickup_address.get('phone', ''),
                'address': return_shipment.pickup_address.get('line1', ''),
                'pincode': return_shipment.pickup_address.get('pincode', ''),
            },
        }
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code not in [200, 201]:
            logger.error(f"Shadowfax reverse pickup failed: {response.text}")
            raise CarrierAPIError(f"Shadowfax reverse error: {response.text}")

        data = response.json()
        return {
            'awb': data.get('awb_number'),
            'label_url': data.get('label_url', ''),
            'response_data': data,
        }
