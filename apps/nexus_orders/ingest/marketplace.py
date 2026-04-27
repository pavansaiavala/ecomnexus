import logging
from decimal import Decimal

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
                    "unit_price_paise": int(Decimal(str(item.get('ItemPrice', {}).get('Amount', 0) or 0)) * 100),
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
        """
        Normalise Flipkart Seller API order format and create nexus Order.
        Flipkart order keys: orderId, orderDate, dispatchByDate, promisedDeliveryDate,
        orderItems[{orderItemId, listingId, sellerSKU, quantity, sellingPrice}]
        """
        logger.info('Ingesting Flipkart order: %s', flipkart_order.get('orderId'))

        items = []
        for item in flipkart_order.get('orderItems', []):
            items.append({
                'sku': item.get('sellerSKU', ''),
                'product_id': None,
                'variant_id': None,
                'quantity': item.get('quantity', 1),
                'unit_price_paise': int(Decimal(str(item.get('sellingPrice', {}).get('amount', 0) or 0)) * 100),
                'line_discount_paise': 0,
            })

        address_info = flipkart_order.get('shippingAddress', {})
        payload = {
            'customer': {
                'phone': address_info.get('contactNumber', ''),
                'email': address_info.get('email', ''),
                'name': address_info.get('name', 'Flipkart Customer'),
            },
            'shipping_address': {
                'name': address_info.get('name', ''),
                'phone': address_info.get('contactNumber', ''),
                'line1': address_info.get('addressLine1', ''),
                'line2': address_info.get('addressLine2', ''),
                'city': address_info.get('city', ''),
                'state': address_info.get('state', ''),
                'pincode': address_info.get('pinCode', ''),
                'country': 'IN',
            },
            'items': items,
            'payment_method': PaymentMethod.PREPAID,
            'comm_channel': 'EMAIL_SMS',
            'external_order_id': flipkart_order.get('orderId'),
            'source_metadata': {
                'platform': 'FLIPKART',
                'order_id': flipkart_order.get('orderId'),
                'dispatch_by': flipkart_order.get('dispatchByDate'),
            },
        }

        return OrderFactory.create_from_payload(
            tenant=tenant,
            payload=payload,
            channel=OrderChannel.FLIPKART,
            fulfilment_type=FulfilmentType.PLATFORM_FULFILLED,
            validate_token=False,
        )

    @classmethod
    def ingest_blinkit_order(cls, tenant, blinkit_order: dict) -> Order:
        """
        Normalise Blinkit (Zomato) quick-commerce order.
        Blinkit orders are always PLATFORM_FULFILLED — they handle last-mile delivery.
        Expected keys: order_id, customer_name, customer_phone, delivery_address, items
        """
        logger.info('Ingesting Blinkit order: %s', blinkit_order.get('order_id'))

        items = []
        for item in blinkit_order.get('items', []):
            items.append({
                'sku': item.get('seller_sku', item.get('sku', '')),
                'product_id': None,
                'variant_id': None,
                'quantity': item.get('quantity', 1),
                'unit_price_paise': int(Decimal(str(item.get('price', 0) or 0)) * 100),
                'line_discount_paise': 0,
            })

        addr = blinkit_order.get('delivery_address', {})
        payload = {
            'customer': {
                'phone': blinkit_order.get('customer_phone', ''),
                'email': blinkit_order.get('customer_email', ''),
                'name': blinkit_order.get('customer_name', 'Blinkit Customer'),
            },
            'shipping_address': {
                'name': blinkit_order.get('customer_name', ''),
                'phone': blinkit_order.get('customer_phone', ''),
                'line1': addr.get('address_line_1', addr.get('full_address', '')),
                'city': addr.get('city', ''),
                'state': addr.get('state', ''),
                'pincode': addr.get('pincode', ''),
                'country': 'IN',
            },
            'items': items,
            'payment_method': PaymentMethod.PREPAID,
            'comm_channel': 'EMAIL_SMS',
            'external_order_id': blinkit_order.get('order_id'),
            'source_metadata': {'platform': 'BLINKIT', 'order_id': blinkit_order.get('order_id')},
        }

        return OrderFactory.create_from_payload(
            tenant=tenant, payload=payload,
            channel=OrderChannel.BLINKIT,
            fulfilment_type=FulfilmentType.PLATFORM_FULFILLED,
            validate_token=False,
        )

    @classmethod
    def ingest_zepto_order(cls, tenant, zepto_order: dict) -> Order:
        """Normalise Zepto quick-commerce order."""
        logger.info('Ingesting Zepto order: %s', zepto_order.get('order_id'))

        items = []
        for item in zepto_order.get('items', []):
            items.append({
                'sku': item.get('seller_sku', ''),
                'product_id': None,
                'variant_id': None,
                'quantity': item.get('quantity', 1),
                'unit_price_paise': int(Decimal(str(item.get('mrp', 0) or 0)) * 100),
                'line_discount_paise': 0,
            })

        addr = zepto_order.get('delivery_address', {})
        payload = {
            'customer': {
                'phone': zepto_order.get('customer_phone', ''),
                'email': zepto_order.get('customer_email', ''),
                'name': zepto_order.get('customer_name', 'Zepto Customer'),
            },
            'shipping_address': {
                'name': zepto_order.get('customer_name', ''),
                'phone': zepto_order.get('customer_phone', ''),
                'line1': addr.get('line1', ''),
                'city': addr.get('city', ''),
                'state': addr.get('state', ''),
                'pincode': addr.get('pincode', ''),
                'country': 'IN',
            },
            'items': items,
            'payment_method': PaymentMethod.PREPAID,
            'comm_channel': 'EMAIL_SMS',
            'external_order_id': zepto_order.get('order_id'),
            'source_metadata': {'platform': 'ZEPTO', 'order_id': zepto_order.get('order_id')},
        }

        return OrderFactory.create_from_payload(
            tenant=tenant, payload=payload,
            channel=OrderChannel.ZEPTO,
            fulfilment_type=FulfilmentType.PLATFORM_FULFILLED,
            validate_token=False,
        )

    @classmethod
    def ingest_swiggy_order(cls, tenant, swiggy_order: dict) -> Order:
        """Normalise Swiggy Instamart order."""
        logger.info('Ingesting Swiggy order: %s', swiggy_order.get('order_id'))

        items = []
        for item in swiggy_order.get('order_items', []):
            items.append({
                'sku': item.get('catalog_id', item.get('sku', '')),
                'product_id': None,
                'variant_id': None,
                'quantity': item.get('quantity', 1),
                'unit_price_paise': int(Decimal(str(item.get('effective_item_price', 0) or 0)) * 100),
                'line_discount_paise': 0,
            })

        addr = swiggy_order.get('delivery_address', {})
        payload = {
            'customer': {
                'phone': swiggy_order.get('customer', {}).get('mobile_number', ''),
                'email': swiggy_order.get('customer', {}).get('email_id', ''),
                'name': swiggy_order.get('customer', {}).get('name', 'Swiggy Customer'),
            },
            'shipping_address': {
                'name': swiggy_order.get('customer', {}).get('name', ''),
                'phone': swiggy_order.get('customer', {}).get('mobile_number', ''),
                'line1': addr.get('apartment', '') + ' ' + addr.get('area', ''),
                'city': addr.get('city', ''),
                'state': addr.get('state', ''),
                'pincode': addr.get('pincode', ''),
                'country': 'IN',
            },
            'items': items,
            'payment_method': PaymentMethod.PREPAID,
            'comm_channel': 'EMAIL_SMS',
            'external_order_id': str(swiggy_order.get('order_id', '')),
            'source_metadata': {'platform': 'SWIGGY_INSTAMART', 'order_id': swiggy_order.get('order_id')},
        }

        return OrderFactory.create_from_payload(
            tenant=tenant, payload=payload,
            channel=OrderChannel.SWIGGY,
            fulfilment_type=FulfilmentType.PLATFORM_FULFILLED,
            validate_token=False,
        )

    @classmethod
    def ingest_meesho_order(cls, tenant, meesho_order: dict) -> Order:
        """Normalise Meesho order format."""
        logger.info('Ingesting Meesho order: %s', meesho_order.get('order_id'))

        items = []
        for item in meesho_order.get('order_items', []):
            items.append({
                'sku': item.get('sku', ''),
                'product_id': None,
                'variant_id': None,
                'quantity': item.get('quantity', 1),
                'unit_price_paise': int(float(item.get('price', 0)) * 100),
                'line_discount_paise': 0,
            })

        addr = meesho_order.get('shipping_address', {})
        payload = {
            'customer': {
                'phone': meesho_order.get('customer_phone', ''),
                'email': meesho_order.get('customer_email', ''),
                'name': meesho_order.get('customer_name', 'Meesho Customer'),
            },
            'shipping_address': {
                'name': addr.get('name', ''),
                'phone': addr.get('phone', ''),
                'line1': addr.get('address_line_1', ''),
                'line2': addr.get('address_line_2', ''),
                'city': addr.get('city', ''),
                'state': addr.get('state', ''),
                'pincode': addr.get('pincode', ''),
                'country': 'IN',
            },
            'items': items,
            'payment_method': PaymentMethod.PREPAID,
            'comm_channel': 'EMAIL_SMS',
            'external_order_id': str(meesho_order.get('order_id', '')),
            'source_metadata': {'platform': 'MEESHO', 'order_id': meesho_order.get('order_id')},
        }

        return OrderFactory.create_from_payload(
            tenant=tenant, payload=payload,
            channel=OrderChannel.MEESHO,
            fulfilment_type=FulfilmentType.PLATFORM_FULFILLED,
            validate_token=False,
        )

    @classmethod
    def ingest_jiomart_order(cls, tenant, jiomart_order: dict) -> Order:
        """Normalise JioMart order format."""
        logger.info('Ingesting JioMart order: %s', jiomart_order.get('orderId'))

        items = []
        for item in jiomart_order.get('lineItems', []):
            items.append({
                'sku': item.get('sellerSku', ''),
                'product_id': None,
                'variant_id': None,
                'quantity': item.get('quantity', 1),
                'unit_price_paise': int(float(item.get('price', {}).get('amount', 0)) * 100),
                'line_discount_paise': 0,
            })

        addr = jiomart_order.get('shippingAddress', {})
        payload = {
            'customer': {
                'phone': addr.get('phone', ''),
                'email': addr.get('email', ''),
                'name': addr.get('name', 'JioMart Customer'),
            },
            'shipping_address': {
                'name': addr.get('name', ''),
                'phone': addr.get('phone', ''),
                'line1': addr.get('addressLine1', ''),
                'line2': addr.get('addressLine2', ''),
                'city': addr.get('city', ''),
                'state': addr.get('state', ''),
                'pincode': addr.get('pincode', ''),
                'country': addr.get('country', 'IN'),
            },
            'items': items,
            'payment_method': PaymentMethod.PREPAID,
            'comm_channel': 'EMAIL_SMS',
            'external_order_id': str(jiomart_order.get('orderId', '')),
            'source_metadata': {'platform': 'JIOMART', 'orderId': jiomart_order.get('orderId')},
        }

        return OrderFactory.create_from_payload(
            tenant=tenant, payload=payload,
            channel=OrderChannel.JIOMART,
            fulfilment_type=FulfilmentType.PLATFORM_FULFILLED,
            validate_token=False,
        )

    @classmethod
    def ingest_myntra_order(cls, tenant, myntra_order: dict) -> Order:
        """Normalise Myntra order format."""
        logger.info('Ingesting Myntra order: %s', myntra_order.get('order_id'))

        items = []
        for item in myntra_order.get('order_lines', []):
            items.append({
                'sku': item.get('seller_sku', ''),
                'product_id': None,
                'variant_id': None,
                'quantity': item.get('quantity', 1),
                'unit_price_paise': int(float(item.get('unit_price', 0)) * 100),
                'line_discount_paise': 0,
            })

        addr = myntra_order.get('shipping_address', {})
        payload = {
            'customer': {
                'phone': myntra_order.get('customer_phone', ''),
                'email': myntra_order.get('customer_email', ''),
                'name': myntra_order.get('customer_name', 'Myntra Customer'),
            },
            'shipping_address': {
                'name': addr.get('name', ''),
                'phone': addr.get('phone', ''),
                'line1': addr.get('address_line_1', ''),
                'line2': addr.get('address_line_2', ''),
                'city': addr.get('city', ''),
                'state': addr.get('state', ''),
                'pincode': addr.get('pincode', ''),
                'country': 'IN',
            },
            'items': items,
            'payment_method': PaymentMethod.PREPAID,
            'comm_channel': 'EMAIL_SMS',
            'external_order_id': str(myntra_order.get('order_id', '')),
            'source_metadata': {'platform': 'MYNTRA', 'order_id': myntra_order.get('order_id')},
        }

        return OrderFactory.create_from_payload(
            tenant=tenant, payload=payload,
            channel=OrderChannel.MYNTRA,
            fulfilment_type=FulfilmentType.PLATFORM_FULFILLED,
            validate_token=False,
        )

    @classmethod
    def ingest_ebay_order(cls, tenant, ebay_order: dict) -> Order:
        """Normalise eBay order format."""
        logger.info('Ingesting eBay order: %s', ebay_order.get('orderId'))

        items = []
        for item in ebay_order.get('lineItems', []):
            items.append({
                'sku': item.get('sku', ''),
                'product_id': None,
                'variant_id': None,
                'quantity': item.get('quantity', 1),
                'unit_price_paise': int(float(item.get('lineItemCost', {}).get('value', 0)) * 100),
                'line_discount_paise': 0,
            })

        addr = ebay_order.get('fulfillmentStartInstructions', [{}])[0].get('shippingStep', {}).get('shipTo', {})
        payload = {
            'customer': {
                'phone': '',  # eBay masks phone numbers
                'email': ebay_order.get('buyer', {}).get('email', ''),
                'name': ebay_order.get('buyer', {}).get('username', 'eBay Customer'),
            },
            'shipping_address': {
                'name': addr.get('fullName', ''),
                'phone': '',
                'line1': addr.get('contactAddress', {}).get('addressLine1', ''),
                'line2': addr.get('contactAddress', {}).get('addressLine2', ''),
                'city': addr.get('contactAddress', {}).get('city', ''),
                'state': addr.get('contactAddress', {}).get('stateOrProvince', ''),
                'pincode': addr.get('contactAddress', {}).get('postalCode', ''),
                'country': addr.get('contactAddress', {}).get('countryCode', ''),
            },
            'items': items,
            'payment_method': PaymentMethod.PREPAID,
            'comm_channel': 'EMAIL_SMS',
            'external_order_id': str(ebay_order.get('orderId', '')),
            'source_metadata': {'platform': 'EBAY', 'orderId': ebay_order.get('orderId')},
        }

        return OrderFactory.create_from_payload(
            tenant=tenant, payload=payload,
            channel=OrderChannel.EBAY,
            fulfilment_type=FulfilmentType.PLATFORM_FULFILLED,
            validate_token=False,
        )

    @classmethod
    def ingest_meta_order(cls, tenant, meta_order: dict) -> Order:
        """Normalise Meta Commerce order format (Facebook/Instagram Shops)."""
        logger.info('Ingesting Meta order: %s', meta_order.get('external_order_id'))

        items = []
        raw_items = meta_order.get('raw_data', {}).get('items', [])
        for item in raw_items:
            items.append({
                'sku': item.get('retailer_id', ''),
                'product_id': None,
                'variant_id': None,
                'quantity': item.get('quantity', 1),
                'unit_price_paise': int(float(item.get('unit_price', 0)) * 100),
                'line_discount_paise': 0,
            })

        addr = meta_order.get('shipping_address', {})
        payload = {
            'customer': {
                'phone': '',
                'email': meta_order.get('buyer_email', ''),
                'name': meta_order.get('buyer_name', 'Meta Customer'),
            },
            'shipping_address': {
                'name': addr.get('name', ''),
                'phone': '',
                'line1': addr.get('street_1', ''),
                'line2': addr.get('street_2', ''),
                'city': addr.get('city', ''),
                'state': addr.get('state', ''),
                'pincode': addr.get('zip', ''),
                'country': addr.get('country', 'US'),
            },
            'items': items,
            'payment_method': PaymentMethod.PREPAID,
            'comm_channel': 'EMAIL_SMS',
            'external_order_id': str(meta_order.get('external_order_id', '')),
            'source_metadata': {'platform': 'META', 'channel': meta_order.get('channel', 'FACEBOOK')},
        }

        return OrderFactory.create_from_payload(
            tenant=tenant, payload=payload,
            channel=OrderChannel.META,
            fulfilment_type=FulfilmentType.PLATFORM_FULFILLED,
            validate_token=False,
        )
