import logging
from typing import Optional

import requests

from .base import BaseCarrierAdapter, CarrierAPIError

logger = logging.getLogger(__name__)


class ShiprocketAdapter(BaseCarrierAdapter):
    """
    Shiprocket API adapter.
    Docs: https://apidocs.shiprocket.in/
    """

    BASE_URL = 'https://apiv2.shiprocket.in/v1/external'

    def _get_auth_token(self) -> str:
        """Get or refresh OAuth token."""
        if self.carrier.api_token and self.carrier.token_expires_at:
            from django.utils import timezone
            if self.carrier.token_expires_at > timezone.now():
                return self.carrier.api_token

        # Login to get token
        url = f"{self.BASE_URL}/auth/login"
        payload = {
            'email': self.carrier.api_key,
            'password': self.carrier.api_secret,
        }
        response = requests.post(url, json=payload)
        response.raise_for_status()
        data = response.json()

        # Save token
        self.carrier.api_token = data.get('token')
        # Token expires in 10 days, we'll refresh after 9
        from datetime import timedelta
        from django.utils import timezone
        self.carrier.token_expires_at = timezone.now() + timedelta(days=9)
        self.carrier.save(update_fields=['api_token', 'token_expires_at'])

        return self.carrier.api_token

    def _get_headers(self) -> dict:
        return {
            'Authorization': f'Bearer {self._get_auth_token()}',
            'Content-Type': 'application/json',
        }

    def generate_awb(self, shipment) -> dict:
        """Generate AWB via Shiprocket."""
        order = shipment.order
        customer = order.customer

        # Build payload
        payload = {
            'order_id': order.order_number,
            'order_date': order.created_at.strftime('%Y-%m-%d %H:%M'),
            'pickup_location': self._get_pickup_location(),
            'billing_customer_name': customer.name[:50] if customer else 'Customer',
            'billing_last_name': '',
            'billing_address': order.shipping_address.get('line1', '')[:100],
            'billing_address_2': order.shipping_address.get('line2', '')[:100],
            'billing_city': order.shipping_address.get('city', ''),
            'billing_pincode': order.shipping_address.get('pincode', ''),
            'billing_state': order.shipping_address.get('state', ''),
            'billing_country': order.shipping_address.get('country', 'India'),
            'billing_email': customer.email[:50] if customer else 'customer@example.com',
            'billing_phone': customer.phone[:15] if customer else '9999999999',
            'shipping_is_billing': True,
            'order_items': self._format_order_items(shipment),
            'payment_method': 'COD' if order.is_cod else 'Prepaid',
            'shipping_charges': order.shipping_paise // 100,
            'giftwrap_charges': order.gift_wrap_paise // 100,
            'transaction_charges': 0,
            'total_discount': (order.discount_paise + order.coupon_discount_paise) // 100,
            'sub_total': order.subtotal_paise // 100,
            'length': shipment.dimensions_cm.get('l', 10),
            'breadth': shipment.dimensions_cm.get('w', 10),
            'height': shipment.dimensions_cm.get('h', 5),
            'weight': shipment.weight_declared_g / 1000,  # Convert to kg
        }

        url = f"{self.BASE_URL}/orders/create/adhoc"
        response = requests.post(url, json=payload, headers=self._get_headers())

        if response.status_code != 200:
            logger.error(f"Shiprocket create order failed: {response.text}")
            raise CarrierAPIError(f"Shiprocket API error: {response.text}")

        data = response.json()

        # Shiprocket returns shipment_id, need to generate AWB separately
        shipment_id = data.get('shipment_id')
        awb_data = self._assign_awb(shipment_id)

        return {
            'awb': awb_data.get('awb_code'),
            'shipment_id': shipment_id,
            'label_url': awb_data.get('label_url', ''),
            'response_data': data,
        }

    def _assign_awb(self, shipment_id: str) -> dict:
        """Assign AWB to shipment."""
        url = f"{self.BASE_URL}/courier/assign/awb"
        payload = {
            'shipment_id': shipment_id,
            'courier_id': None,  # Let Shiprocket choose
        }
        response = requests.post(url, json=payload, headers=self._get_headers())
        response.raise_for_status()
        return response.json()

    def _get_pickup_location(self) -> str:
        """Get default pickup location."""
        # This would typically come from warehouse settings
        return 'Primary'

    def _format_order_items(self, shipment) -> list:
        """Format items for Shiprocket."""
        items = []
        for line_item in shipment.order.line_items.filter(is_deleted=False):
            items.append({
                'name': line_item.product_name[:100],
                'sku': line_item.sku[:50],
                'units': line_item.quantity,
                'selling_price': line_item.unit_price_paise // 100,
                'discount': line_item.line_discount_paise // 100,
                'tax': line_item.tax_paise // 100,
            })
        return items

    def cancel_shipment(self, awb: str) -> bool:
        """Cancel shipment with Shiprocket."""
        # First get shipment ID from AWB
        shipment_id = self._get_shipment_id_from_awb(awb)
        if not shipment_id:
            return False

        url = f"{self.BASE_URL}/orders/cancel"
        payload = {'ids': [shipment_id]}
        response = requests.post(url, json=payload, headers=self._get_headers())
        return response.status_code == 200

    def _get_shipment_id_from_awb(self, awb: str) -> Optional[str]:
        """Lookup shipment ID by AWB."""
        url = f"{self.BASE_URL}/courier/track/awb/{awb}"
        response = requests.get(url, headers=self._get_headers())
        if response.status_code == 200:
            data = response.json()
            return data.get('shipment_id')
        return None

    def track_shipment(self, awb: str) -> list:
        """Get tracking updates from Shiprocket."""
        url = f"{self.BASE_URL}/courier/track/awb/{awb}"
        response = requests.get(url, headers=self._get_headers())

        if response.status_code != 200:
            return []

        data = response.json()
        tracking_data = data.get('tracking_data', {})
        activities = tracking_data.get('shipment_track_activities', [])

        events = []
        for activity in activities:
            events.append({
                'event_type': self._map_status(activity.get('status')),
                'event_code': activity.get('status', ''),
                'event_description': activity.get('activity', ''),
                'location': activity.get('location', ''),
                'event_timestamp': activity.get('date'),
                'raw_payload': activity,
            })
        return events

    def _map_status(self, shiprocket_status: str) -> str:
        """Map Shiprocket status to our status."""
        status_map = {
            'PICKED UP': 'PICKUP',
            'IN TRANSIT': 'IN_TRANSIT',
            'OUT FOR DELIVERY': 'OUT_FOR_DELIVERY',
            'DELIVERED': 'DELIVERED',
            'UNDELIVERED': 'NDR',
            'RTO': 'RTO',
        }
        return status_map.get(shiprocket_status, 'IN_TRANSIT')

    def serviceability_check(self, pincode: str, cod: bool = False) -> dict:
        """Check if Shiprocket services a pincode."""
        url = f"{self.BASE_URL}/courier/serviceability"
        params = {
            'pickup_postcode': '400001',  # Default pickup
            'delivery_postcode': pincode,
            'cod': 1 if cod else 0,
            'weight': 1,  # 1 kg default
        }
        response = requests.get(url, params=params, headers=self._get_headers())

        if response.status_code != 200:
            return {'serviceable': False}

        data = response.json()
        available_couriers = data.get('data', {}).get('available_courier_companies', [])

        return {
            'serviceable': len(available_couriers) > 0,
            'cod_available': cod and len(available_couriers) > 0,
            'estimated_delivery_days': min(
                (c.get('estimated_delivery_days', 7) for c in available_couriers),
                default=7
            ),
        }

    def create_reverse_pickup(self, return_shipment) -> dict:
        """Create reverse pickup (RTO)."""
        # Shiprocket handles RTO automatically for forward shipments
        # This would be used for customer-initiated returns
        raise NotImplementedError("Reverse pickup not implemented for Shiprocket")
