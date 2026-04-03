import logging

from apps.nexus_orders.models import (
    CommChannel,
    FulfilmentType,
    OrderChannel,
)
from apps.nexus_orders.services.order_factory import OrderFactory

logger = logging.getLogger(__name__)


class WhatsAppOrderIngest:
    """
    Creates orders from WhatsApp bot flow.
    Called by Flowise webhook after payment confirmation.
    Sets channel=WHATSAPP and comm_channel=WHATSAPP.
    """

    @classmethod
    def create_order(cls, tenant, flowise_payload: dict):
        """
        Flowise sends structured payload after bot checkout completes.
        Map to OrderFactory format.
        comm_channel always WHATSAPP for these orders.
        """
        logger.info(f"Creating order from WhatsApp bot flow")

        # Extract customer info
        customer = flowise_payload.get('customer', {})
        address = flowise_payload.get('shipping_address', {})
        items = flowise_payload.get('items', [])
        payment_method = flowise_payload.get('payment_method', 'COD')

        normalised = {
            "customer": {
                "phone": customer.get('phone', ''),
                "email": customer.get('email', ''),
                "name": customer.get('name', ''),
            },
            "shipping_address": {
                "name": address.get('name', customer.get('name', '')),
                "phone": address.get('phone', customer.get('phone', '')),
                "line1": address.get('line1', ''),
                "line2": address.get('line2', ''),
                "city": address.get('city', ''),
                "state": address.get('state', ''),
                "state_code": address.get('state_code', ''),
                "pincode": address.get('pincode', ''),
                "country": address.get('country', 'IN'),
                "country_code": address.get('country_code', 'IN'),
            },
            "items": [
                {
                    "sku": item.get('sku', ''),
                    "product_id": item.get('product_id'),
                    "variant_id": item.get('variant_id'),
                    "quantity": item.get('quantity', 1),
                    "unit_price_paise": item.get('unit_price_paise', 0),
                    "line_discount_paise": item.get('line_discount_paise', 0),
                }
                for item in items
            ],
            "payment_method": payment_method,
            "comm_channel": CommChannel.WHATSAPP,
            "shipping_paise": flowise_payload.get('shipping_paise', 0),
            "source_metadata": {
                "source": "whatsapp_bot",
                "flowise_session_id": flowise_payload.get('session_id'),
            },
        }

        return OrderFactory.create_from_payload(
            tenant=tenant,
            payload=normalised,
            channel=OrderChannel.WHATSAPP,
            fulfilment_type=FulfilmentType.SELF_SHIP,
            validate_token=False,  # Bot flow doesn't use checkout token
        )
