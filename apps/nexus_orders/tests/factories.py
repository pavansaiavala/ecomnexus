import factory
from factory.django import DjangoModelFactory

from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_customers.tests.factories import CustomerFactory
from apps.nexus_orders.models import (
    BulkOperation,
    CommChannel,
    FulfilmentType,
    Order,
    OrderChannel,
    OrderLineItem,
    OrderNote,
    OrderStatus,
    OrderStatusHistory,
    PaymentMethod,
    PaymentStatus,
)
from apps.nexus_products.tests.factories import ProductFactory, ProductVariantFactory


class OrderFactory(DjangoModelFactory):
    class Meta:
        model = Order

    tenant = factory.SubFactory(TenantFactory)
    channel = OrderChannel.WEBSITE
    fulfilment_type = FulfilmentType.SELF_SHIP
    customer = factory.SubFactory(CustomerFactory)
    shipping_address = factory.LazyAttribute(lambda o: {
        "name": o.customer.name,
        "phone": o.customer.phone,
        "line1": "123 Test Street",
        "city": "Mumbai",
        "state": "Maharashtra",
        "state_code": "MH",
        "pincode": "400001",
        "country": "India",
        "country_code": "IN",
    })
    payment_method = PaymentMethod.COD
    payment_status = PaymentStatus.UNPAID
    comm_channel = CommChannel.EMAIL_SMS
    status = OrderStatus.PENDING_PAYMENT
    subtotal_paise = 10000
    grand_total_paise = 10000
    currency = 'INR'


class ConfirmedOrderFactory(OrderFactory):
    status = OrderStatus.CONFIRMED
    payment_status = PaymentStatus.PAID
    confirmed_at = factory.Faker('date_time')


class OrderLineItemFactory(DjangoModelFactory):
    class Meta:
        model = OrderLineItem

    tenant = factory.SubFactory(TenantFactory)
    order = factory.SubFactory(OrderFactory)
    product = factory.SubFactory(ProductFactory)
    variant = factory.SubFactory(ProductVariantFactory)
    sku = factory.LazyAttribute(lambda o: o.variant.sku if o.variant else o.product.sku)
    product_name = factory.LazyAttribute(lambda o: o.product.name)
    quantity = 1
    unit_price_paise = 10000
    line_total_paise = 10000


class OrderStatusHistoryFactory(DjangoModelFactory):
    class Meta:
        model = OrderStatusHistory

    tenant = factory.SubFactory(TenantFactory)
    order = factory.SubFactory(OrderFactory)
    from_status = ''
    to_status = OrderStatus.CONFIRMED


class OrderNoteFactory(DjangoModelFactory):
    class Meta:
        model = OrderNote

    tenant = factory.SubFactory(TenantFactory)
    order = factory.SubFactory(OrderFactory)
    note = factory.Faker('sentence')
    is_pinned = False
    added_by = factory.SubFactory(UserFactory)


class BulkOperationFactory(DjangoModelFactory):
    class Meta:
        model = BulkOperation

    tenant = factory.SubFactory(TenantFactory)
    operation_type = 'BULK_CONFIRM'
    order_ids = factory.LazyFunction(list)
    order_numbers = factory.LazyFunction(list)
    total_count = 0
    status = 'QUEUED'
