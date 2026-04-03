import factory

from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_customers.models import Customer, CustomerAddress, CustomerSegment


class CustomerFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Customer

    tenant = factory.SubFactory(TenantFactory)
    phone = factory.Sequence(lambda n: f'+9199000{n:05d}')
    email = factory.Sequence(lambda n: f'customer{n}@example.com')
    name = factory.Faker('name')
    rfm_segment = 'NEW'
    source_channel = 'WEBSITE'


class CustomerAddressFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = CustomerAddress

    tenant = factory.SubFactory(TenantFactory)
    customer = factory.SubFactory(CustomerFactory)
    line1 = factory.Faker('street_address')
    city = factory.Faker('city')
    state = 'Maharashtra'
    pincode = '400001'
    country = 'IN'
    label = 'HOME'
    is_default = True


class CustomerSegmentFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = CustomerSegment

    tenant = factory.SubFactory(TenantFactory)
    name = factory.Sequence(lambda n: f'Segment {n}')
    rules_json = factory.LazyFunction(lambda: {'rfm_segment': 'CHAMPION'})
