import logging

import requests

from .base import BaseCarrierAdapter, CarrierAPIError

logger = logging.getLogger(__name__)


class AramexAdapter(BaseCarrierAdapter):
    """
    Aramex API adapter.
    Docs: https://www.aramex.com/developers/apis
    Middle East cross-border carrier with global reach.
    """

    BASE_URL = 'https://ws.aramex.net/ShippingAPI.V2'

    def _get_client_info(self) -> dict:
        """Build Aramex ClientInfo block from credentials."""
        creds = self.carrier.api_credentials_encrypted or {}
        return {
            'UserName': creds.get('username', self.carrier.api_key),
            'Password': creds.get('password', self.carrier.api_secret),
            'AccountNumber': creds.get('account_number', ''),
            'AccountEntity': creds.get('account_entity', ''),
            'AccountPin': creds.get('account_pin', ''),
            'AccountCountryCode': creds.get('country_code', 'AE'),
            'Version': 'v2.0',
        }

    def _get_headers(self) -> dict:
        return {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        }

    def generate_awb(self, shipment) -> dict:
        """Generate AWB via Aramex."""
        order = shipment.order
        customer = order.customer

        payload = {
            'ClientInfo': self._get_client_info(),
            'Shipments': [{
                'Shipper': {
                    'AccountNumber': self._get_client_info()['AccountNumber'],
                    'PartyAddress': {
                        'City': 'Dubai',
                        'CountryCode': 'AE',
                        'PostCode': '',
                    },
                },
                'Consignee': {
                    'PersonName': customer.name[:50] if customer else 'Customer',
                    'PhoneNumber1': customer.phone[:15] if customer else '9999999999',
                    'EmailAddress': customer.email[:50] if customer else '',
                    'PartyAddress': {
                        'Line1': order.shipping_address.get('line1', ''),
                        'Line2': order.shipping_address.get('line2', ''),
                        'City': order.shipping_address.get('city', ''),
                        'StateOrProvinceCode': order.shipping_address.get('state', ''),
                        'PostCode': order.shipping_address.get('pincode', ''),
                        'CountryCode': order.shipping_address.get('country_code', 'AE'),
                    },
                },
                'ThirdParty': {},
                'Reference1': order.order_number,
                'ShippingDateTime': order.created_at.isoformat(),
                'Details': {
                    'ActualWeight': {'Value': shipment.weight_declared_g / 1000, 'Unit': 'KG'},
                    'NumberOfPieces': 1,
                    'ProductGroup': 'EXP',
                    'ProductType': 'PPX',
                    'PaymentType': 'P',
                    'DescriptionOfGoods': 'E-commerce shipment',
                    'CashOnDeliveryAmount': {
                        'Value': order.grand_total_paise / 100 if order.is_cod else 0,
                        'CurrencyCode': 'AED',
                    },
                    'Dimensions': {
                        'Length': shipment.dimensions_cm.get('l', 10),
                        'Width': shipment.dimensions_cm.get('w', 10),
                        'Height': shipment.dimensions_cm.get('h', 5),
                        'Unit': 'CM',
                    },
                },
            }],
            'LabelInfo': {'ReportID': 9201, 'ReportType': 'URL'},
        }

        url = f"{self.BASE_URL}/Shipping/CreateShipments"
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code != 200:
            logger.error(f"Aramex create shipment failed: {response.text}")
            raise CarrierAPIError(f"Aramex API error: {response.text}")

        data = response.json()

        if data.get('HasErrors'):
            errors = data.get('Notifications', [])
            error_msg = errors[0].get('Message') if errors else 'Unknown error'
            raise CarrierAPIError(f"Aramex error: {error_msg}")

        shipments = data.get('Shipments', [])
        awb = shipments[0].get('ID') if shipments else None

        return {
            'awb': awb,
            'label_url': data.get('ShipmentLabel', {}).get('LabelURL', ''),
            'response_data': data,
        }

    def cancel_shipment(self, awb: str) -> bool:
        """Cancel shipment with Aramex."""
        url = f"{self.BASE_URL}/Shipping/CancelPickup"
        payload = {
            'ClientInfo': self._get_client_info(),
            'ShipmentNumber': awb,
        }
        response = requests.post(url, json=payload, headers=self._get_headers())
        if response.status_code != 200:
            logger.error(f"Aramex cancel failed for AWB {awb}: {response.text}")
            return False
        return not response.json().get('HasErrors', True)

    def track_shipment(self, awb: str) -> list:
        """Get tracking updates from Aramex."""
        url = f"{self.BASE_URL}/Tracking/TrackShipments"
        payload = {
            'ClientInfo': self._get_client_info(),
            'Shipments': [awb],
            'GetLastTrackingUpdateOnly': False,
        }
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code != 200:
            return []

        data = response.json()
        results = data.get('TrackingResults', [])

        events = []
        for result in results:
            for update in result.get('Value', []):
                events.append({
                    'event_type': self._map_status(update.get('UpdateCode', '')),
                    'event_code': update.get('UpdateCode', ''),
                    'event_description': update.get('UpdateDescription', ''),
                    'location': update.get('UpdateLocation', ''),
                    'event_timestamp': update.get('UpdateDateTime'),
                    'raw_payload': update,
                })
        return events

    def _map_status(self, aramex_code: str) -> str:
        status_map = {
            'SH003': 'PICKUP',
            'SH005': 'IN_TRANSIT',
            'SH014': 'OUT_FOR_DELIVERY',
            'SH069': 'DELIVERED',
            'SH006': 'NDR',
            'SH160': 'RTO',
        }
        return status_map.get(aramex_code, 'IN_TRANSIT')

    def serviceability_check(self, pincode: str, cod: bool = False) -> dict:
        """Check if Aramex services a location."""
        url = f"{self.BASE_URL}/Location/FetchCities"
        payload = {
            'ClientInfo': self._get_client_info(),
            'CountryCode': 'AE',
            'NameStartsWith': pincode,
        }
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code != 200:
            return {'serviceable': False}

        data = response.json()
        cities = data.get('Cities', [])

        return {
            'serviceable': len(cities) > 0,
            'cod_available': cod and len(cities) > 0,
            'estimated_delivery_days': 5,
        }

    def create_reverse_pickup(self, return_shipment) -> dict:
        """Create reverse pickup via Aramex."""
        url = f"{self.BASE_URL}/Shipping/CreatePickup"
        payload = {
            'ClientInfo': self._get_client_info(),
            'Pickup': {
                'PickupAddress': {
                    'Line1': return_shipment.pickup_address.get('line1', ''),
                    'City': return_shipment.pickup_address.get('city', ''),
                    'CountryCode': return_shipment.pickup_address.get('country_code', 'AE'),
                },
                'PickupContact': {
                    'PersonName': return_shipment.pickup_address.get('name', ''),
                    'PhoneNumber1': return_shipment.pickup_address.get('phone', ''),
                },
                'Reference1': return_shipment.awb,
                'NumberOfPieces': 1,
                'ShipmentWeight': {'Value': 1, 'Unit': 'KG'},
            },
        }
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code != 200:
            logger.error(f"Aramex reverse pickup failed: {response.text}")
            raise CarrierAPIError(f"Aramex reverse pickup error: {response.text}")

        data = response.json()
        return {
            'awb': data.get('ProcessedPickup', {}).get('ID'),
            'pickup_guid': data.get('ProcessedPickup', {}).get('GUID'),
            'label_url': '',
            'response_data': data,
        }
