import logging

import requests

from .base import BaseCarrierAdapter, CarrierAPIError

logger = logging.getLogger(__name__)


class NaqelAdapter(BaseCarrierAdapter):
    """
    Naqel Express API adapter.
    Docs: https://www.naqelexpress.com/developers
    Middle East carrier covering GCC and broader MENA region.
    """

    BASE_URL = 'https://api.naqelexpress.com/api/v2'

    def _get_headers(self) -> dict:
        creds = self.carrier.api_credentials_encrypted or {}
        return {
            'Authorization': f'Bearer {self.carrier.api_token or self.carrier.api_key}',
            'X-Client-Id': creds.get('client_id', self.carrier.api_key),
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        }

    def generate_awb(self, shipment) -> dict:
        """Generate AWB via Naqel Express."""
        order = shipment.order
        customer = order.customer

        payload = {
            'clientReference': order.order_number,
            'serviceType': 'EXPRESS',
            'shipper': {
                'accountNo': (self.carrier.api_credentials_encrypted or {}).get(
                    'account_number', ''
                ),
                'city': 'Riyadh',
                'countryCode': 'SA',
            },
            'consignee': {
                'name': customer.name[:50] if customer else 'Customer',
                'phone': customer.phone[:15] if customer else '9999999999',
                'email': customer.email[:50] if customer else '',
                'addressLine1': order.shipping_address.get('line1', ''),
                'addressLine2': order.shipping_address.get('line2', ''),
                'city': order.shipping_address.get('city', ''),
                'province': order.shipping_address.get('state', ''),
                'postalCode': order.shipping_address.get('pincode', ''),
                'countryCode': order.shipping_address.get('country_code', 'SA'),
            },
            'paymentMode': 'COD' if order.is_cod else 'PP',
            'codAmount': order.grand_total_paise / 100 if order.is_cod else 0,
            'currency': 'SAR',
            'pieces': 1,
            'weight': shipment.weight_declared_g / 1000,
            'dimensions': {
                'length': shipment.dimensions_cm.get('l', 10),
                'width': shipment.dimensions_cm.get('w', 10),
                'height': shipment.dimensions_cm.get('h', 5),
            },
            'goodsDescription': 'E-commerce shipment',
        }

        url = f"{self.BASE_URL}/shipments/book"
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code not in [200, 201]:
            logger.error(f"Naqel create shipment failed: {response.text}")
            raise CarrierAPIError(f"Naqel API error: {response.text}")

        data = response.json()

        if data.get('errorCode'):
            raise CarrierAPIError(f"Naqel error: {data.get('errorMessage', 'Unknown error')}")

        return {
            'awb': data.get('waybillNo'),
            'booking_ref': data.get('bookingRef', ''),
            'label_url': data.get('labelUrl', ''),
            'response_data': data,
        }

    def cancel_shipment(self, awb: str) -> bool:
        """Cancel shipment with Naqel."""
        url = f"{self.BASE_URL}/shipments/{awb}/cancel"
        response = requests.post(url, headers=self._get_headers())
        if response.status_code != 200:
            logger.error(f"Naqel cancel failed for AWB {awb}: {response.text}")
            return False
        return response.json().get('status') == 'CANCELLED'

    def track_shipment(self, awb: str) -> list:
        """Get tracking updates from Naqel."""
        url = f"{self.BASE_URL}/tracking/{awb}"
        response = requests.get(url, headers=self._get_headers())

        if response.status_code != 200:
            return []

        data = response.json()
        milestones = data.get('milestones', [])

        events = []
        for milestone in milestones:
            events.append({
                'event_type': self._map_status(milestone.get('code', '')),
                'event_code': milestone.get('code', ''),
                'event_description': milestone.get('description', ''),
                'location': milestone.get('location', ''),
                'event_timestamp': milestone.get('dateTime'),
                'raw_payload': milestone,
            })
        return events

    def _map_status(self, naqel_code: str) -> str:
        status_map = {
            'PKU': 'PICKUP',
            'ITR': 'IN_TRANSIT',
            'ARD': 'IN_TRANSIT',
            'OFD': 'OUT_FOR_DELIVERY',
            'DLV': 'DELIVERED',
            'UND': 'NDR',
            'RTO': 'RTO',
            'RTD': 'RTO_DELIVERED',
        }
        return status_map.get(naqel_code, 'IN_TRANSIT')

    def serviceability_check(self, pincode: str, cod: bool = False) -> dict:
        """Check if Naqel services a location."""
        url = f"{self.BASE_URL}/serviceability/check"
        params = {
            'originCity': 'Riyadh',
            'destinationPostCode': pincode,
            'countryCode': 'SA',
        }
        response = requests.get(url, params=params, headers=self._get_headers())

        if response.status_code != 200:
            return {'serviceable': False}

        data = response.json()
        is_serviceable = data.get('serviceable', False)

        return {
            'serviceable': is_serviceable,
            'cod_available': cod and data.get('codAvailable', False),
            'estimated_delivery_days': data.get('estimatedDays', 4),
        }

    def create_reverse_pickup(self, return_shipment) -> dict:
        """Create reverse pickup via Naqel."""
        url = f"{self.BASE_URL}/shipments/reverse"
        payload = {
            'originalWaybill': return_shipment.awb,
            'pickupAddress': {
                'name': return_shipment.pickup_address.get('name', ''),
                'phone': return_shipment.pickup_address.get('phone', ''),
                'addressLine1': return_shipment.pickup_address.get('line1', ''),
                'city': return_shipment.pickup_address.get('city', ''),
                'postalCode': return_shipment.pickup_address.get('pincode', ''),
                'countryCode': return_shipment.pickup_address.get('country_code', 'SA'),
            },
        }
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code not in [200, 201]:
            logger.error(f"Naqel reverse pickup failed: {response.text}")
            raise CarrierAPIError(f"Naqel reverse pickup error: {response.text}")

        data = response.json()
        return {
            'awb': data.get('reverseWaybillNo'),
            'label_url': data.get('labelUrl', ''),
            'response_data': data,
        }
