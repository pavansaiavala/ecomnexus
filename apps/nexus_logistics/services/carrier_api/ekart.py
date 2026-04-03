import logging

import requests

from .base import BaseCarrierAdapter, CarrierAPIError

logger = logging.getLogger(__name__)


class EkartAdapter(BaseCarrierAdapter):
    """
    Ekart (Flipkart Logistics) API adapter.
    """

    BASE_URL = 'https://api.ekartlogistics.com'

    def _get_headers(self) -> dict:
        return {
            'Authorization': f'Bearer {self.carrier.api_token or self.carrier.api_key}',
            'Content-Type': 'application/json',
            'X-Client-Id': self.carrier.api_key,
        }

    def generate_awb(self, shipment) -> dict:
        """Generate AWB via Ekart."""
        order = shipment.order
        customer = order.customer

        payload = {
            'client_order_id': order.order_number,
            'delivery_address': {
                'first_name': customer.name[:50] if customer else 'Customer',
                'last_name': '',
                'address_line1': order.shipping_address.get('line1', ''),
                'address_line2': order.shipping_address.get('line2', ''),
                'city': order.shipping_address.get('city', ''),
                'state': order.shipping_address.get('state', ''),
                'pincode': order.shipping_address.get('pincode', ''),
                'phone': customer.phone[:15] if customer else '9999999999',
                'email': customer.email[:50] if customer else '',
            },
            'payment_mode': 'COD' if order.is_cod else 'PREPAID',
            'cod_amount': order.grand_total_paise / 100 if order.is_cod else 0,
            'total_amount': order.grand_total_paise / 100,
            'items': [
                {
                    'product_id': line_item.sku,
                    'product_title': line_item.product_name[:100],
                    'quantity': line_item.quantity,
                    'price': line_item.unit_price_paise / 100,
                }
                for line_item in shipment.order.line_items.filter(is_deleted=False)
            ],
            'weight': shipment.weight_declared_g / 1000,
            'dimensions': {
                'length': shipment.dimensions_cm.get('l', 10),
                'breadth': shipment.dimensions_cm.get('w', 10),
                'height': shipment.dimensions_cm.get('h', 5),
            },
        }

        url = f"{self.BASE_URL}/v2/shipments/create"
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code not in [200, 201]:
            logger.error(f"Ekart create shipment failed: {response.text}")
            raise CarrierAPIError(f"Ekart API error: {response.text}")

        data = response.json()

        return {
            'awb': data.get('tracking_id'),
            'shipment_id': data.get('shipment_id'),
            'label_url': data.get('label_url', ''),
            'response_data': data,
        }

    def cancel_shipment(self, awb: str) -> bool:
        """Cancel shipment with Ekart."""
        url = f"{self.BASE_URL}/v2/shipments/{awb}/cancel"
        response = requests.post(url, headers=self._get_headers())
        return response.status_code in [200, 201]

    def track_shipment(self, awb: str) -> list:
        """Get tracking updates from Ekart."""
        url = f"{self.BASE_URL}/v2/shipments/{awb}/track"
        response = requests.get(url, headers=self._get_headers())

        if response.status_code != 200:
            return []

        data = response.json()
        tracking_events = data.get('tracking_events', [])

        events = []
        for event in tracking_events:
            events.append({
                'event_type': self._map_status(event.get('status', '')),
                'event_code': event.get('status_code', ''),
                'event_description': event.get('status', ''),
                'location': event.get('location', ''),
                'event_timestamp': event.get('timestamp'),
                'raw_payload': event,
            })
        return events

    def _map_status(self, ekart_status: str) -> str:
        """Map Ekart status to our status."""
        status_map = {
            'PICKED_UP': 'PICKUP',
            'IN_TRANSIT': 'IN_TRANSIT',
            'OUT_FOR_DELIVERY': 'OUT_FOR_DELIVERY',
            'DELIVERED': 'DELIVERED',
            'UNDELIVERED': 'NDR',
            'RTO_INITIATED': 'RTO',
            'RTO_DELIVERED': 'RTO_DELIVERED',
        }
        return status_map.get(ekart_status, 'IN_TRANSIT')

    def serviceability_check(self, pincode: str, cod: bool = False) -> dict:
        """Check if Ekart services a pincode."""
        url = f"{self.BASE_URL}/v2/serviceability/check"
        params = {
            'pincode': pincode,
            'payment_mode': 'COD' if cod else 'PREPAID',
        }
        response = requests.get(url, params=params, headers=self._get_headers())

        if response.status_code != 200:
            return {'serviceable': False}

        data = response.json()
        is_serviceable = data.get('serviceable', False)

        return {
            'serviceable': is_serviceable,
            'cod_available': cod and is_serviceable,
            'estimated_delivery_days': data.get('estimated_delivery_days', 5),
        }

    def create_reverse_pickup(self, return_shipment) -> dict:
        """Create reverse pickup."""
        raise NotImplementedError("Reverse pickup not implemented for Ekart")
