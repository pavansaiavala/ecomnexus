"""
Test factories for nexus_channels app.
"""
from __future__ import annotations

import factory
from factory.django import DjangoModelFactory

from apps.nexus_channels.models import (
    ChannelConnection,
    ChannelAdapterSkuMapping,
    ChannelWebhookLog,
    ChannelPushLog,
    SyncJob,
    ChannelPricingRule,
)
from apps.nexus_core.tests.factories import TenantFactory, UserFactory


class ChannelConnectionFactory(DjangoModelFactory):
    """Factory for ChannelConnection model."""

    class Meta:
        model = ChannelConnection

    tenant = factory.SubFactory(TenantFactory)
    channel_code = factory.Iterator(['SHOPIFY', 'FLIPKART', 'AMAZON_SELLER', 'MEESHO'])
    connection_name = factory.Sequence(lambda n: f'connection-{n}')
    credentials = factory.LazyAttribute(lambda _: {
        '_encrypted': True,
        '_version': 1,
        'payload': 'test-encrypted-payload'
    })
    config = factory.LazyAttribute(lambda _: {})
    webhook_secret = factory.Faker('uuid4')
    webhook_endpoint_url = factory.LazyAttribute(
        lambda o: f'https://api.example.com/webhooks/{o.channel_code.lower()}/'
    )
    status = 'ACTIVE'
    health_status = factory.LazyAttribute(lambda _: {
        'healthy': True,
        'latency_ms': 150,
        'checked_at': '2024-01-01T00:00:00Z'
    })


class ChannelAdapterSkuMappingFactory(DjangoModelFactory):
    """Factory for ChannelAdapterSkuMapping model."""

    class Meta:
        model = ChannelAdapterSkuMapping

    tenant = factory.SubFactory(TenantFactory)
    connection = factory.SubFactory(ChannelConnectionFactory)
    nexus_variant_id = factory.Faker('uuid4')
    channel_sku = factory.Sequence(lambda n: f'SKU-{n:05d}')
    channel_variant_id = factory.Sequence(lambda n: f'VAR-{n:05d}')
    channel_listing_id = factory.Sequence(lambda n: f'LIST-{n:05d}')
    channel_warehouse_code = factory.Faker('bothify', text='WH##')
    is_active = True


class ChannelWebhookLogFactory(DjangoModelFactory):
    """Factory for ChannelWebhookLog model."""

    class Meta:
        model = ChannelWebhookLog

    tenant = factory.SubFactory(TenantFactory)
    connection = factory.SubFactory(ChannelConnectionFactory)
    event_type = factory.Iterator(['order.created', 'order.updated', 'product.updated'])
    channel_event_id = factory.Faker('uuid4')
    payload = factory.LazyAttribute(lambda _: {'test': 'data'})
    signature_valid = True
    processing_result = factory.Iterator(['SUCCESS', 'PENDING', 'FAILED'])
    processing_error = ''


class ChannelPushLogFactory(DjangoModelFactory):
    """Factory for ChannelPushLog model."""

    class Meta:
        model = ChannelPushLog

    tenant = factory.SubFactory(TenantFactory)
    connection = factory.SubFactory(ChannelConnectionFactory)
    push_type = factory.Iterator(['INVENTORY', 'PRICE', 'FULFILLMENT'])
    entity_id = factory.Faker('uuid4')
    request_payload = factory.LazyAttribute(lambda _: {'test': 'data'})
    response_status = factory.Iterator([200, 201, 400, 500])
    success = factory.Iterator([True, False])
    attempt_count = factory.Iterator([1, 2, 3])


class SyncJobFactory(DjangoModelFactory):
    """Factory for SyncJob model."""

    class Meta:
        model = SyncJob

    tenant = factory.SubFactory(TenantFactory)
    sync_type = factory.Iterator(['PRODUCT', 'INVENTORY', 'ORDER', 'PRICE'])
    channel_code = factory.Iterator(['SHOPIFY', 'FLIPKART', 'AMAZON_SELLER'])
    status = factory.Iterator(['PENDING', 'RUNNING', 'COMPLETED', 'FAILED'])
    progress_pct = factory.Iterator([0, 25, 50, 75, 100])
    total_entities = factory.Faker('random_int', min=0, max=1000)
    processed_entities = factory.Faker('random_int', min=0, max=1000)
    failed_entities = factory.Faker('random_int', min=0, max=100)
    entity_ids = factory.LazyAttribute(lambda _: [])
    errors_json = factory.LazyAttribute(lambda _: {})
    config = factory.LazyAttribute(lambda _: {})


class ChannelPricingRuleFactory(DjangoModelFactory):
    """Factory for ChannelPricingRule model."""

    class Meta:
        model = ChannelPricingRule

    tenant = factory.SubFactory(TenantFactory)
    channel_code = factory.Iterator(['SHOPIFY', 'FLIPKART', 'AMAZON_SELLER'])
    commission_rate_pct = factory.Faker('random_int', min=0, max=20)
    markup_pct = factory.Faker('random_int', min=0, max=30)
    min_price_paise = factory.Faker('random_int', min=1000, max=5000)
    max_price_paise = factory.Faker('random_int', min=10000, max=50000)
    price_sync_enabled = True
    inventory_buffer = factory.Faker('random_int', min=0, max=10)
    is_active = True
