import factory

from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_products.models import (
    Product,
    ProductAttribute,
    ProductCategory,
    ProductImage,
    ProductVariant,
)


class ProductCategoryFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = ProductCategory

    tenant = factory.SubFactory(TenantFactory)
    name = factory.Sequence(lambda n: f'Category {n}')
    slug = factory.Sequence(lambda n: f'category-{n}')


class ProductAttributeFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = ProductAttribute

    tenant = factory.SubFactory(TenantFactory)
    name = factory.Sequence(lambda n: f'Attribute {n}')
    values_json = factory.LazyFunction(lambda: ['Small', 'Medium', 'Large'])
    is_variant_attribute = True
    display_order = factory.Sequence(lambda n: n)


class ProductFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Product

    tenant = factory.SubFactory(TenantFactory)
    sku = factory.Sequence(lambda n: f'SKU-{n:05d}')
    name = factory.Sequence(lambda n: f'Product {n}')
    description = 'Test product description'
    status = 'ACTIVE'
    brand = 'TestBrand'
    hsn_code = '61091000'


class ProductVariantFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = ProductVariant

    tenant = factory.SubFactory(TenantFactory)
    product = factory.SubFactory(ProductFactory)
    sku = factory.Sequence(lambda n: f'VAR-{n:05d}')
    attributes_json = factory.LazyFunction(lambda: {'size': 'M', 'color': 'Blue'})
    price = 99900
    compare_price = 129900
    cost_price = 50000
    stock_status = 'IN_STOCK'


class ProductImageFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = ProductImage

    tenant = factory.SubFactory(TenantFactory)
    product = factory.SubFactory(ProductFactory)
    url = 'https://cdn.example.com/image.jpg'
    alt_text = 'Product image'
    display_order = 0
    is_primary = True
