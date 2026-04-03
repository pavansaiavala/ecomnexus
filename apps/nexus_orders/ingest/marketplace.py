import logging

from apps.nexus_orders.models import (
    FulfilmentType,
    Order,
    OrderChannel,
    OrderStatus,
    PaymentMethod,
)
from apps.nexus_orders.services.order_factory import OrderFactory

logger = logging.getLogger(__name__)


class MarketplaceIngest:
    """
    Handles platform-fulfilled order ingestion from:
    Amazon SP-API, Flipkart API, Blinkit, Zepto, Swiggy.
    Always creates orders with fulfilment_type=PLATFORM_FULFILLED.
    """

    @classmethod
    def ingest_amazon_order(cls, tenant, amazon_order: dict) -> Order:
        """Normalise Amazon SP-API order format."""
        logger.info(f"Ingesting Amazon order: {amazon_order.get('AmazonOrderId')}")

        # Map Amazon order status
        status_map = {
            'Pending': OrderStatus.PENDING_PAYMENT,
            'Unshipped': OrderStatus.CONFIRMED,
            'PartiallyShipped': OrderStatus.PROCESSING,
            'Shipped': OrderStatus.SHIPPED,
            'Canceled': OrderStatus.CANCELLED,
        }

        # Build payload
        payload = {
            "customer": {
                "phone": amazon_order.get('BuyerInfo', {}).get('BuyerPhone', ''),
                "email": amazon_order.get('BuyerInfo', {}).get('BuyerEmail', ''),
                "name": amazon_order.get('BuyerInfo', {}).get('BuyerName', 'Amazon Customer'),
            },
            "shipping_address": cls._parse_amazon_address(
                amazon_order.get('ShippingAddress', {})
            ),
            "items": [
                {
                    "sku": item.get('SellerSKU', ''),
                    "product_id": None,  # Will be looked up by SKU
                    "variant_id": None,
                    "quantity": item.get('QuantityOrdered', 1),
                    "unit_price_paise": int(float(item.get('ItemPrice', {}).get('Amount', 0)) * 100),
                    "line_discount_paise": 0,
                }
                for item in amazon_order.get('OrderItems', [])
            ],
            "payment_method": PaymentMethod.PREPAID,  # Amazon is always prepaid
            "external_order_id": amazon_order.get('AmazonOrderId'),
            "source_metadata": {
                "platform": "AMAZON",
                "amazon_order_id": amazon_order.get('AmazonOrderId'),
                "marketplace_id": amazon_order.get('MarketplaceId'),
            },
        }

        order = OrderFactory.create_from_payload(
            tenant=tenant,
            payload=payload,
            channel=OrderChannel.AMAZON,
            fulfilment_type=FulfilmentType.PLATFORM_FULFILLED,
            validate_token=False,
        )

        # Set status from Amazon
        amazon_status = amazon_order.get('OrderStatus')
        if amazon_status in status_map:
            order.status = status_map[amazon_status]
            order.save(update_fields=['status'])

        return order

    @classmethod
    def _parse_amazon_address(cls, addr: dict) -> dict:
        """Parse Amazon address format to Nexus format."""
        return {
            "name": addr.get('Name', ''),
            "phone": "",
            "line1": addr.get('AddressLine1', ''),
            "line2": addr.get('AddressLine2', ''),
            "city": addr.get('City', ''),
            "state": addr.get('StateOrRegion', ''),
            "state_code": addr.get('StateOrRegion', ''),
            "pincode": addr.get('PostalCode', ''),
            "country": addr.get('Country', ''),
            "country_code": addr.get('CountryCode', ''),
        }

    @classmethod
    def ingest_flipkart_order(cls, tenant, flipkart_order: dict) -> Order:
        """Normalise Flipkart Seller API order format."""
        logger.info(f"Ingesting Flipkart order: {flipkart_order.get('orderId')}")

        # Stub implementation - full implementation in Batch 5
        logger.warning("Flipkart order ingestion stub - implement in Batch 5")
        return None

    @classmethod
    def ingest_blinkit_order(cls, tenant, blinkit_order: dict) -> Order:
        """Normalise Blinkit order format."""
        logger.info(f"Ingesting Blinkit order")
        logger.warning("Blinkit order ingestion stub - implement in Batch 5")
        return None

    @classmethod
    def ingest_zepto_order(cls, tenant, zepto_order: dict) -> Order:
        """Normalise Zepto order format."""
        logger.info(f"Ingesting Zepto order")
        logger.warning("Zepto order ingestion stub - implement in Batch 5")
        return None

    @classmethod
    def ingest_swiggy_order(cls, tenant, swiggy_order: dict) -> Order:
        """Normalise Swiggy Instamart order format."""
        logger.info(f"Ingesting Swiggy order")
        logger.warning("Swiggy order ingestion stub - implement in Batch 5")
        return None
