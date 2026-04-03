import pytest

from apps.nexus_core.managers import set_current_tenant
from apps.nexus_core.tests.factories import TenantFactory

from .factories import (
    ProductCategoryFactory,
    ProductFactory,
    ProductImageFactory,
    ProductVariantFactory,
)

pytestmark = pytest.mark.django_db


class TestProduct:

    def test_create_product(self, public_tenant):
        tenant = TenantFactory()
        product = ProductFactory(tenant=tenant)
        assert product.sku.startswith('SKU-')
        assert product.status == 'ACTIVE'
        assert str(product) == f"{product.sku} — {product.name}"

    def test_product_unique_sku_per_tenant(self, public_tenant):
        tenant = TenantFactory()
        ProductFactory(tenant=tenant, sku='UNIQUE-001')
        with pytest.raises(Exception):
            ProductFactory(tenant=tenant, sku='UNIQUE-001')

    def test_product_same_sku_different_tenants(self, public_tenant):
        t1 = TenantFactory()
        t2 = TenantFactory()
        p1 = ProductFactory(tenant=t1, sku='SHARED-SKU')
        p2 = ProductFactory(tenant=t2, sku='SHARED-SKU')
        assert p1.pk != p2.pk


class TestProductVariant:

    def test_create_variant(self, public_tenant):
        tenant = TenantFactory()
        product = ProductFactory(tenant=tenant)
        variant = ProductVariantFactory(tenant=tenant, product=product)
        assert variant.price == 99900
        assert variant.attributes_json == {'size': 'M', 'color': 'Blue'}

    def test_variant_belongs_to_product(self, public_tenant):
        tenant = TenantFactory()
        product = ProductFactory(tenant=tenant)
        ProductVariantFactory(tenant=tenant, product=product)
        ProductVariantFactory(tenant=tenant, product=product)
        assert product.variants.count() == 2


class TestProductCategory:

    def test_category_tree(self, public_tenant):
        tenant = TenantFactory()
        parent = ProductCategoryFactory(tenant=tenant, name='Clothing', slug='clothing')
        child = ProductCategoryFactory(
            tenant=tenant, name='T-Shirts', slug='t-shirts', parent=parent
        )
        assert child.parent == parent
        assert parent.get_children().filter(pk=child.pk).exists()

    def test_product_category_assignment(self, public_tenant):
        tenant = TenantFactory()
        category = ProductCategoryFactory(tenant=tenant)
        product = ProductFactory(tenant=tenant, category=category)
        assert product.category == category


class TestProductImage:

    def test_create_image(self, public_tenant):
        tenant = TenantFactory()
        product = ProductFactory(tenant=tenant)
        image = ProductImageFactory(tenant=tenant, product=product)
        assert image.is_primary is True
        assert product.images.count() == 1


class TestProductTenantIsolation:

    def test_tenant_scoping(self, public_tenant):
        from apps.nexus_products.models import Product

        t1 = TenantFactory()
        t2 = TenantFactory()
        ProductFactory(tenant=t1, name='Tenant1 Product')
        ProductFactory(tenant=t2, name='Tenant2 Product')

        set_current_tenant(t1)
        products = Product.objects.all()
        names = [p.name for p in products]
        assert 'Tenant1 Product' in names
        assert 'Tenant2 Product' not in names
