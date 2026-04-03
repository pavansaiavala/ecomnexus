import factory

from apps.nexus_core.models import ApiKey, Domain, Tenant, TenantSettings, User


class TenantFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Tenant

    name = factory.Sequence(lambda n: f'Tenant {n}')
    schema_name = factory.Sequence(lambda n: f'tenant_{n}')
    plan = 'STARTER'
    region = 'INDIA'
    is_active = True
    timezone = 'Asia/Kolkata'
    currency = 'INR'

    @factory.post_generation
    def create_domain(self, create, extracted, **kwargs):
        if not create:
            return
        Domain.objects.get_or_create(
            domain=f'{self.schema_name}.localhost',
            tenant=self,
            defaults={'is_primary': True},
        )


class UserFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = User

    email = factory.Sequence(lambda n: f'user{n}@nexus.test')
    first_name = factory.Faker('first_name')
    last_name = factory.Faker('last_name')
    role = 'OWNER'
    is_active = True
    tenant = factory.SubFactory(TenantFactory)

    @factory.post_generation
    def password(self, create, extracted, **kwargs):
        if not create:
            return
        self.set_password(extracted or 'testpass123')
        self.save()


class TenantSettingsFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = TenantSettings

    tenant = factory.SubFactory(TenantFactory)
    key = factory.Sequence(lambda n: f'setting_key_{n}')
    value = 'default_value'
    data_type = 'STRING'
    is_sensitive = False
    description = 'Test setting'


class ApiKeyFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = ApiKey
        exclude = ['_raw_key']

    tenant = factory.SubFactory(TenantFactory)
    name = factory.Sequence(lambda n: f'API Key {n}')
    key_prefix = 'nxk_test'
    key_hash = factory.LazyAttribute(
        lambda o: __import__('hashlib').sha256(b'test_key').hexdigest()
    )
    scopes = factory.LazyFunction(list)
    rate_limit_rpm = 100
    is_active = True
