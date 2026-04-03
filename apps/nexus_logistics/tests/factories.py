import factory
from factory.django import DjangoModelFactory

from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_logistics.models import (
    Carrier,
    CarrierRoutingRule,
    Manifest,
    NDR,
    Shipment,
    ShipmentEvent,
)
from apps.nexus_orders.tests.factories import OrderFactory


class CarrierFactory(DjangoModelFactory):
    class Meta:
        model = Carrier

    tenant = factory.SubFactory(TenantFactory)
    code = factory.Sequence(lambda n: f'CARRIER{n}')
    name = factory.Sequence(lambda n: f'Carrier {n}')
    display_name = factory.Sequence(lambda n: f'Carrier Display {n}')
    is_active = True
    api_type = 'SHIPROCKET'
    supports_cod = True
    supports_prepaid = True


class ShipmentFactory(DjangoModelFactory):
    class Meta:
        model = Shipment

    tenant = factory.SubFactory(TenantFactory)
    order = factory.SubFactory(OrderFactory)
    carrier = factory.SubFactory(CarrierFactory)
    awb = factory.Sequence(lambda n: f'AWB{n:010d}')
    status = 'CREATED'
    shipment_type = 'FORWARD'
    weight_declared_g = 500


class ShipmentEventFactory(DjangoModelFactory):
    class Meta:
        model = ShipmentEvent

    tenant = factory.SubFactory(TenantFactory)
    shipment = factory.SubFactory(ShipmentFactory)
    event_type = 'IN_TRANSIT'
    event_description = 'Shipment in transit'
    event_timestamp = factory.Faker('date_time')


class ManifestFactory(DjangoModelFactory):
    class Meta:
        model = Manifest

    tenant = factory.SubFactory(TenantFactory)
    carrier = factory.SubFactory(CarrierFactory)
    manifest_number = factory.Sequence(lambda n: f'MF-TEST-{n:04d}')
    status = 'OPEN'


class NDRFactory(DjangoModelFactory):
    class Meta:
        model = NDR

    tenant = factory.SubFactory(TenantFactory)
    shipment = factory.SubFactory(ShipmentFactory)
    attempt_number = 1
    status = 'OPEN'
    reason = 'CUSTOMER_NOT_AVAILABLE'


class CarrierRoutingRuleFactory(DjangoModelFactory):
    class Meta:
        model = CarrierRoutingRule

    tenant = factory.SubFactory(TenantFactory)
    name = factory.Sequence(lambda n: f'Rule {n}')
    priority = factory.Sequence(lambda n: n)
    carrier = factory.SubFactory(CarrierFactory)
    is_active = True
    conditions_json = factory.LazyFunction(dict)
