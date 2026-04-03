import logging

import requests

from .base import BaseCarrierAdapter, CarrierAPIError

logger = logging.getLogger(__name__)


class DelhiveryAdapter(BaseCarrierAdapter):
    """
    Delhivery API adapter.
    Docs: https://docs.delhivery.com/
    """

    BASE_URL = 'https://track.delhivery.com'

    def _get_headers(self) -> dict:
        return {
            'Authorization': f'Token {self.carrier.api_token or self.carrier.api_key}',
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        }

    def generate_awb(self, shipment) -> dict:
        """Generate AWB via Delhivery."""
        order = shipment.order
        customer = order.customer

        # Format items
        items = []
        for line_item in shipment.order.line_items.filter(is_deleted=False):
            items.append({
                'name': line_item.product_name[:100],
                'sku': line_item.sku[:50],
                'units': line_item.quantity,
                'selling_price': line_item.unit_price_paise / 100,
            })

        # Build waybill request
        payload = {
            'shipments': [{
                'name': customer.name[:50] if customer else 'Customer',
                'add': order.shipping_address.get('line1', ''),
                'address': order.shipping_address.get('line1', ''),
                'address_secondary': order.shipping_address.get('line2', ''),
                'city': order.shipping_address.get('city', ''),
                'state': order.shipping_address.get('state', ''),
                'country': order.shipping_address.get('country_code', 'IN'),
                'pin': order.shipping_address.get('pincode', ''),
                'phone': customer.phone[:15] if customer else '9999999999',
                'email': customer.email[:50] if customer else '',
                'order': order.order_number,
                'payment_mode': 'COD' if order.is_cod else 'Prepaid',
                'cod_amount': order.grand_total_paise / 100 if order.is_cod else 0,
                'shipping_mode': 'Surface',
                'weight': shipment.weight_declared_g / 1000,
                'dimensions': {
                    'length': shipment.dimensions_cm.get('l', 10),
                    'width': shipment.dimensions_cm.get('w', 10),
                    'height': shipment.dimensions_cm.get('h', 5),
                },
                'products': items,
            }],
            'pickup_location': {
                'name': self._get_pickup_location(),
                'add': 'Warehouse Address',
                'city': 'Mumbai',
                'pin': '400001',
                'country': 'IN',
                'phone': '9999999999',
            },
        }

        url = f"{self.BASE_URL}/cmu/push/json/?format=json"
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code != 200:
            logger.error(f"Delhivery create shipment failed: {response.text}")
            raise CarrierAPIError(f"Delhivery API error: {response.text}")

        data = response.json()
        packages = data.get('packages', [])

        if not packages or packages[0].get('status') != 'Success':
            error_msg = packages[0].get('remarks', 'Unknown error') if packages else 'No packages'
            raise CarrierAPIError(f"Delhivery error: {error_msg}")

        pkg = packages[0]

        return {
            'awb': pkg.get('waybill'),
            'refnum': pkg.get('refnum'),
            'label_url': '',  # Delhivery provides label separately
            'response_data': data,
        }

    def _get_pickup_location(self) -> str:
        """Get pickup location name."""
        return 'Primary'

    def cancel_shipment(self, awb: str) -> bool:
        """Cancel shipment with Delhivery."""
        url = f"{self.BASE_URL}/p/cancel-waybill"
        payload = {'waybill': awb}
        response = requests.post(url, json=payload, headers=self._get_headers())
        return response.status_code == 200

    def track_shipment(self, awb: str) -> list:
        """Get tracking updates from Delhivery."""
        url = f"{self.BASE_URL}/packages/json"
        params = {'waybill': awb, 'token': self.carrier.api_token or self.carrier.api_key}
        response = requests.get(url, params=params, headers=self._get_headers())

        if response.status_code != 200:
            return []

        data = response.json()
        shipments = data.get('ShipmentData', [])

        if not shipments:
            return []

        shipment = shipments[0].get('Shipment', {})
        scans = shipment.get('Scans', [])

        events = []
        for scan in scans:
            scan_detail = scan.get('ScanDetail', {})
            events.append({
                'event_type': self._map_status(scan_detail.get('Scan', '')),
                'event_code': scan_detail.get('ScanCode', ''),
                'event_description': scan_detail.get('Scan', ''),
                'location': scan_detail.get('ScanLocation', ''),
                'event_timestamp': scan.get('ScanDateTime'),
                'raw_payload': scan,
            })
        return events

    def _map_status(self, delhivery_status: str) -> str:
        """Map Delhivery status to our status."""
        status_map = {
            'PICKED UP': 'PICKUP',
            'IN TRANSIT': 'IN_TRANSIT',
            'OUT FOR DELIVERY': 'OUT_FOR_DELIVERY',
            'DELIVERED': 'DELIVERED',
            'UNDELIVERED': 'NDR',
            'RETURN TO ORIGIN': 'RTO',
        }
        return status_map.get(delhivery_status, 'IN_TRANSIT')

    def serviceability_check(self, pincode: str, cod: bool = False) -> dict:
        """Check if Delhivery services a pincode."""
        url = f"{self.BASE_URL}/c/api/pin-codes/json"
        params = {'filter_codes': pincode}
        response = requests.get(url, params=params, headers=self._get_headers())

        if response.status_code != 200:
            return {'serviceable': False}

        data = response.json()
        delivery_codes = data.get('delivery_codes', [])

        if not delivery_codes:
            return {'serviceable': False}

        pincode_data = delivery_codes[0].get('postal_code', {})
        is_serviceable = pincode_data.get('district') is not None

        return {
            'serviceable': is_serviceable,
            'cod_available': cod and is_serviceable,
            'estimated_delivery_days': 3,  # Default estimate
        }

    def create_reverse_pickup(self, return_shipment) -> dict:
        """Create reverse pickup."""
        raise NotImplementedError("Reverse pickup not implemented for Delhivery")
