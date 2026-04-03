import logging

import requests

from .base import BaseCarrierAdapter, CarrierAPIError

logger = logging.getLogger(__name__)


class SMSAAdapter(BaseCarrierAdapter):
    """
    SMSA Express API adapter.
    Docs: https://www.smsaexpress.com/developer
    Primary Saudi Arabia carrier with strong COD support.
    """

    BASE_URL = 'https://api.smsaexpress.com/api/v1'

    def _get_headers(self) -> dict:
        return {
            'X-API-Key': self.carrier.api_key,
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        }

    def generate_awb(self, shipment) -> dict:
        """Generate AWB via SMSA Express."""
        order = shipment.order
        customer = order.customer

        payload = {
            'refNo': order.order_number,
            'consignee': {
                'name': customer.name[:50] if customer else 'Customer',
                'phone': customer.phone[:15] if customer else '9999999999',
                'email': customer.email[:50] if customer else '',
                'address': {
                    'line1': order.shipping_address.get('line1', ''),
                    'line2': order.shipping_address.get('line2', ''),
                    'city': order.shipping_address.get('city', ''),
                    'region': order.shipping_address.get('state', ''),
                    'postCode': order.shipping_address.get('pincode', ''),
                    'country': order.shipping_address.get('country_code', 'SA'),
                },
            },
            'shipType': 'DLV',
            'paymentType': 'COD' if order.is_cod else 'PRE',
            'codAmount': order.grand_total_paise / 100 if order.is_cod else 0,
            'currency': 'SAR',
            'declaredValue': order.grand_total_paise / 100,
            'weight': shipment.weight_declared_g / 1000,
            'pieces': 1,
            'description': 'E-commerce shipment',
            'dimensions': {
                'length': shipment.dimensions_cm.get('l', 10),
                'width': shipment.dimensions_cm.get('w', 10),
                'height': shipment.dimensions_cm.get('h', 5),
            },
        }

        url = f"{self.BASE_URL}/shipments"
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code not in [200, 201]:
            logger.error(f"SMSA create shipment failed: {response.text}")
            raise CarrierAPIError(f"SMSA API error: {response.text}")

        data = response.json()

        if not data.get('success'):
            raise CarrierAPIError(f"SMSA error: {data.get('error', 'Unknown error')}")

        return {
            'awb': data.get('sawb'),
            'label_url': data.get('labelUrl', ''),
            'response_data': data,
        }

    def cancel_shipment(self, awb: str) -> bool:
        """Cancel shipment with SMSA."""
        url = f"{self.BASE_URL}/shipments/{awb}/cancel"
        response = requests.post(url, headers=self._get_headers())
        if response.status_code != 200:
            logger.error(f"SMSA cancel failed for AWB {awb}: {response.text}")
            return False
        return response.json().get('success', False)

    def track_shipment(self, awb: str) -> list:
        """Get tracking updates from SMSA."""
        url = f"{self.BASE_URL}/tracking"
        params = {'awb': awb}
        response = requests.get(url, params=params, headers=self._get_headers())

        if response.status_code != 200:
            return []

        data = response.json()
        activities = data.get('trackingDetails', [])

        events = []
        for activity in activities:
            events.append({
                'event_type': self._map_status(activity.get('activityCode', '')),
                'event_code': activity.get('activityCode', ''),
                'event_description': activity.get('activity', ''),
                'location': activity.get('location', ''),
                'event_timestamp': activity.get('activityDate'),
                'raw_payload': activity,
            })
        return events

    def _map_status(self, smsa_code: str) -> str:
        status_map = {
            'PKD': 'PICKUP',
            'TRS': 'IN_TRANSIT',
            'OFD': 'OUT_FOR_DELIVERY',
            'DLV': 'DELIVERED',
            'UDL': 'NDR',
            'RTS': 'RTO',
        }
        return status_map.get(smsa_code, 'IN_TRANSIT')

    def serviceability_check(self, pincode: str, cod: bool = False) -> dict:
        """Check if SMSA services a location."""
        url = f"{self.BASE_URL}/cities/check"
        params = {'postCode': pincode, 'country': 'SA'}
        response = requests.get(url, params=params, headers=self._get_headers())

        if response.status_code != 200:
            return {'serviceable': False}

        data = response.json()
        is_serviceable = data.get('serviceable', False)

        return {
            'serviceable': is_serviceable,
            'cod_available': cod and data.get('codAvailable', True),
            'estimated_delivery_days': data.get('estimatedDays', 3),
        }

    def create_reverse_pickup(self, return_shipment) -> dict:
        """Create reverse pickup via SMSA."""
        url = f"{self.BASE_URL}/shipments/reverse"
        payload = {
            'originalAwb': return_shipment.awb,
            'pickupAddress': {
                'name': return_shipment.pickup_address.get('name', ''),
                'phone': return_shipment.pickup_address.get('phone', ''),
                'line1': return_shipment.pickup_address.get('line1', ''),
                'city': return_shipment.pickup_address.get('city', ''),
                'postCode': return_shipment.pickup_address.get('pincode', ''),
                'country': 'SA',
            },
        }
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code not in [200, 201]:
            logger.error(f"SMSA reverse pickup failed: {response.text}")
            raise CarrierAPIError(f"SMSA reverse pickup error: {response.text}")

        data = response.json()
        return {
            'awb': data.get('reverseSawb'),
            'label_url': data.get('labelUrl', ''),
            'response_data': data,
        }
