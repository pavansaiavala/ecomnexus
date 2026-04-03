import logging

import requests

from .base import BaseCarrierAdapter, CarrierAPIError

logger = logging.getLogger(__name__)


class FetchrAdapter(BaseCarrierAdapter):
    """
    Fetchr API adapter.
    Docs: https://docs.fetchr.us/
    UAE primary carrier with doorstep collection and GPS-based delivery.
    """

    BASE_URL = 'https://api.fetchr.us/v3'

    def _get_headers(self) -> dict:
        return {
            'Authorization': f'Bearer {self.carrier.api_token or self.carrier.api_key}',
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        }

    def generate_awb(self, shipment) -> dict:
        """Generate AWB via Fetchr."""
        order = shipment.order
        customer = order.customer

        payload = {
            'order_reference': order.order_number,
            'type': 'delivery',
            'customer': {
                'name': customer.name[:50] if customer else 'Customer',
                'phone': customer.phone[:15] if customer else '9999999999',
                'email': customer.email[:50] if customer else '',
            },
            'delivery_address': {
                'line_1': order.shipping_address.get('line1', ''),
                'line_2': order.shipping_address.get('line2', ''),
                'city': order.shipping_address.get('city', ''),
                'emirate': order.shipping_address.get('state', ''),
                'country': order.shipping_address.get('country_code', 'AE'),
                'latitude': order.shipping_address.get('latitude'),
                'longitude': order.shipping_address.get('longitude'),
            },
            'payment': {
                'type': 'cod' if order.is_cod else 'prepaid',
                'amount': order.grand_total_paise / 100 if order.is_cod else 0,
                'currency': 'AED',
            },
            'parcel': {
                'weight': shipment.weight_declared_g / 1000,
                'length': shipment.dimensions_cm.get('l', 10),
                'width': shipment.dimensions_cm.get('w', 10),
                'height': shipment.dimensions_cm.get('h', 5),
                'description': 'E-commerce order',
            },
            'doorstep_collection': False,
        }

        url = f"{self.BASE_URL}/orders"
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code not in [200, 201]:
            logger.error(f"Fetchr create order failed: {response.text}")
            raise CarrierAPIError(f"Fetchr API error: {response.text}")

        data = response.json()
        order_data = data.get('data', {})

        return {
            'awb': order_data.get('tracking_no'),
            'fetchr_id': order_data.get('id'),
            'label_url': order_data.get('label_url', ''),
            'response_data': data,
        }

    def cancel_shipment(self, awb: str) -> bool:
        """Cancel shipment with Fetchr."""
        url = f"{self.BASE_URL}/orders/{awb}/cancel"
        response = requests.post(url, headers=self._get_headers())
        if response.status_code != 200:
            logger.error(f"Fetchr cancel failed for AWB {awb}: {response.text}")
            return False
        return response.json().get('data', {}).get('status') == 'cancelled'

    def track_shipment(self, awb: str) -> list:
        """Get tracking updates from Fetchr."""
        url = f"{self.BASE_URL}/orders/{awb}/tracking"
        response = requests.get(url, headers=self._get_headers())

        if response.status_code != 200:
            return []

        data = response.json()
        timeline = data.get('data', {}).get('timeline', [])

        events = []
        for entry in timeline:
            events.append({
                'event_type': self._map_status(entry.get('status', '')),
                'event_code': entry.get('status', ''),
                'event_description': entry.get('description', ''),
                'location': entry.get('location', {}).get('name', ''),
                'event_timestamp': entry.get('timestamp'),
                'raw_payload': entry,
            })
        return events

    def _map_status(self, fetchr_status: str) -> str:
        status_map = {
            'created': 'MANIFESTED',
            'collected': 'PICKUP',
            'in_transit': 'IN_TRANSIT',
            'out_for_delivery': 'OUT_FOR_DELIVERY',
            'delivered': 'DELIVERED',
            'failed_delivery': 'NDR',
            'returning': 'RTO',
            'returned': 'RTO_DELIVERED',
        }
        return status_map.get(fetchr_status, 'IN_TRANSIT')

    def serviceability_check(self, pincode: str, cod: bool = False) -> dict:
        """Check if Fetchr services a location."""
        url = f"{self.BASE_URL}/coverage/check"
        params = {'area': pincode, 'country': 'AE'}
        response = requests.get(url, params=params, headers=self._get_headers())

        if response.status_code != 200:
            return {'serviceable': False}

        data = response.json()
        coverage = data.get('data', {})
        is_serviceable = coverage.get('covered', False)

        return {
            'serviceable': is_serviceable,
            'cod_available': cod and coverage.get('cod_enabled', True),
            'estimated_delivery_days': coverage.get('estimated_days', 2),
            'doorstep_collection': coverage.get('doorstep_collection', False),
        }

    def create_reverse_pickup(self, return_shipment) -> dict:
        """Create reverse pickup (doorstep collection) via Fetchr."""
        url = f"{self.BASE_URL}/orders"
        payload = {
            'order_reference': f"RVP-{return_shipment.awb}",
            'type': 'collection',
            'customer': {
                'name': return_shipment.pickup_address.get('name', ''),
                'phone': return_shipment.pickup_address.get('phone', ''),
            },
            'collection_address': {
                'line_1': return_shipment.pickup_address.get('line1', ''),
                'city': return_shipment.pickup_address.get('city', ''),
                'country': return_shipment.pickup_address.get('country_code', 'AE'),
            },
            'doorstep_collection': True,
        }
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code not in [200, 201]:
            logger.error(f"Fetchr reverse pickup failed: {response.text}")
            raise CarrierAPIError(f"Fetchr reverse pickup error: {response.text}")

        data = response.json()
        return {
            'awb': data.get('data', {}).get('tracking_no'),
            'label_url': data.get('data', {}).get('label_url', ''),
            'response_data': data,
        }
