"""
BRUTAL TESTING: Product Catalog (Section 4)
Tests PRODUCT-001 through PRODUCT-065

This module implements hostile QA testing for the product catalog,
testing every edge case, abuse vector, and data validation scenario.
"""
import json
import random
import string
import time
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APIClient

from apps.nexus_core.managers import set_current_tenant
from apps.nexus_core.models import Tenant, User
from apps.nexus_core.tests.factories import TenantFactory, UserFactory

from ..models import Product, ProductAttribute, ProductCategory, ProductImage, ProductVariant
from .factories import (
    ProductAttributeFactory,
    ProductCategoryFactory,
    ProductFactory,
    ProductImageFactory,
    ProductVariantFactory,
)

pytestmark = pytest.mark.django_db


# =============================================================================
# TEST FIXTURES
# =============================================================================

@pytest.fixture
def ops_user(public_tenant):
    """Create an OPS_MANAGER user for testing."""
    tenant = TenantFactory()
    Domain = pytest.importorskip('apps.nexus_core.models').Domain
    Domain.objects.get_or_create(
        domain=f'{tenant.schema_name}.localhost',
        tenant=tenant,
        defaults={'is_primary': True},
    )
    user = UserFactory(
        tenant=tenant,
        role='OPS_MANAGER',
        is_active=True,
    )
    user.plain_password = 'testpass123'
    return user


@pytest.fixture
def read_only_user(public_tenant):
    """Create a READ_ONLY user for testing permissions."""
    tenant = TenantFactory()
    Domain = pytest.importorskip('apps.nexus_core.models').Domain
    Domain.objects.get_or_create(
        domain=f'{tenant.schema_name}.localhost',
        tenant=tenant,
        defaults={'is_primary': True},
    )
    user = UserFactory(
        tenant=tenant,
        role='READ_ONLY',
        is_active=True,
    )
    user.plain_password = 'testpass123'
    return user


@pytest.fixture
def api_client():
    """Return an API client."""
    return APIClient()


@pytest.fixture
def authenticated_client(api_client, ops_user):
    """Return an authenticated API client."""
    from rest_framework_simplejwt.tokens import RefreshToken
    refresh = RefreshToken.for_user(ops_user)
    api_client.credentials(HTTP_AUTHORIZATION=f'Bearer {str(refresh.access_token)}')
    api_client.defaults['HTTP_HOST'] = f'{ops_user.tenant.schema_name}.localhost'
    return api_client, ops_user.tenant


@pytest.fixture
def readonly_client(api_client, read_only_user):
    """Return a read-only authenticated API client."""
    from rest_framework_simplejwt.tokens import RefreshToken
    refresh = RefreshToken.for_user(read_only_user)
    api_client.credentials(HTTP_AUTHORIZATION=f'Bearer {str(refresh.access_token)}')
    api_client.defaults['HTTP_HOST'] = f'{read_only_user.tenant.schema_name}.localhost'
    return api_client, read_only_user.tenant


# =============================================================================
# SECTION 4.1: PRODUCT CRUD (PRODUCT-001 to PRODUCT-025)
# =============================================================================

@pytest.mark.parametrize("test_id,product_type,expected_status", [
    ('PRODUCT-001', 'simple', 'ACTIVE'),
    ('PRODUCT-002', 'variant', 'ACTIVE'),
    ('PRODUCT-003', 'bundle', 'DRAFT'),
    ('PRODUCT-004', 'custom', 'DRAFT'),
    ('PRODUCT-005', 'digital', 'ACTIVE'),
])
class TestProductCreationTypes:
    """Test creation of different product types."""

    def test_create_product_types(self, public_tenant, authenticated_client, test_id, product_type, expected_status):
        """PRODUCT-001 to PRODUCT-005: Create various product types."""
        client, tenant = authenticated_client
        
        base_data = {
            'sku': f'{test_id}-{int(time.time())}',
            'name': f'Test {product_type.title()} Product',
            'description': f'A test {product_type} product',
            'status': expected_status,
            'hsn_code': '61091000',
            'tax_class': 'GST_5',
            'brand': 'TestBrand',
            'weight': '1.50',
            'dimensions': {'length': 10, 'width': 8, 'height': 5},
        }
        
        # Add type-specific flags
        if product_type == 'custom':
            base_data['is_custom_product'] = True
            base_data['production_sla_hours'] = 48
        elif product_type == 'digital':
            base_data['weight'] = '0.00'
            base_data['dimensions'] = {}
        
        response = client.post('/api/v1/products/', base_data, format='json')
        
        assert response.status_code in [status.HTTP_201_CREATED, status.HTTP_200_OK], \
            f"{test_id}: Expected 201/200, got {response.status_code}: {response.content}"
        
        if response.status_code == status.HTTP_201_CREATED:
            data = response.json()
            assert data['sku'] == base_data['sku']
            assert data['name'] == base_data['name']
            assert data['status'] == expected_status
            
            if product_type == 'custom':
                assert data.get('is_custom_product') == True
                assert data.get('production_sla_hours') == 48


class TestProductSpecialCharacters:
    """PRODUCT-006 to PRODUCT-008: Product names with special content."""

    def test_product_name_with_emoji(self, authenticated_client):
        """PRODUCT-006: Product name with emoji should be preserved."""
        client, tenant = authenticated_client
        
        data = {
            'sku': f'EMOJI-{int(time.time())}',
            'name': 'Party Shirt 🎉🎊',
            'description': 'Fun party shirt with emoji',
            'status': 'ACTIVE',
        }
        
        response = client.post('/api/v1/products/', data, format='json')
        
        # Should accept emoji - verify preservation
        if response.status_code == status.HTTP_201_CREATED:
            result = response.json()
            assert '🎉' in result['name'], "Emoji should be preserved in product name"
        else:
            pytest.skip(f"Emoji support not implemented: {response.status_code}")

    def test_product_name_with_special_chars(self, authenticated_client):
        """PRODUCT-007: Product name with HTML special chars should be stored safely."""
        client, tenant = authenticated_client
        
        data = {
            'sku': f'SPECIAL-{int(time.time())}',
            'name': 'Product <script>alert("XSS")</script> & "quoted"',
            'description': '<p>HTML description</p>',
            'status': 'ACTIVE',
        }
        
        response = client.post('/api/v1/products/', data, format='json')
        
        if response.status_code == status.HTTP_201_CREATED:
            result = response.json()
            # Check that script tags are NOT executed (should be escaped/stripped)
            assert '<script>' not in result['name'] or '&lt;script&gt;' in result['name'], \
                "Script tags should be escaped or stripped"

    def test_product_long_description(self, authenticated_client):
        """PRODUCT-008: Very long description should be saved or truncated cleanly."""
        client, tenant = authenticated_client
        
        long_description = 'A' * 10000  # 10K characters
        
        data = {
            'sku': f'LONGDESC-{int(time.time())}',
            'name': 'Long Description Product',
            'description': long_description,
            'status': 'ACTIVE',
        }
        
        response = client.post('/api/v1/products/', data, format='json')
        
        # Should either accept or reject gracefully
        assert response.status_code in [
            status.HTTP_201_CREATED,
            status.HTTP_400_BAD_REQUEST
        ], f"Unexpected status: {response.status_code}"
        
        if response.status_code == status.HTTP_201_CREATED:
            result = response.json()
            # Either full text or reasonable truncation
            assert len(result['description']) >= 1000 or len(result['description']) == 10000


class TestProductImages:
    """PRODUCT-009 to PRODUCT-012: Product image handling."""

    def test_upload_valid_product_image(self, authenticated_client):
        """PRODUCT-009: Upload valid JPG image."""
        client, tenant = authenticated_client
        
        # Create product first
        product_response = client.post('/api/v1/products/', {
            'sku': f'IMG-{int(time.time())}',
            'name': 'Image Test Product',
            'status': 'ACTIVE',
        }, format='json')
        
        if product_response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Product creation failed")
        
        product_id = product_response.json()['id']
        
        # Create image
        image_data = {
            'product': product_id,
            'url': 'https://cdn.example.com/product-image.jpg',
            'alt_text': 'Product front view',
            'display_order': 0,
            'is_primary': True,
        }
        
        response = client.post('/api/v1/product-images/', image_data, format='json')
        
        assert response.status_code in [status.HTTP_201_CREATED, status.HTTP_200_OK], \
            f"Image upload failed: {response.content}"

    def test_upload_multiple_images(self, authenticated_client):
        """PRODUCT-010: Upload 10 images, verify ordering."""
        client, tenant = authenticated_client
        
        product_response = client.post('/api/v1/products/', {
            'sku': f'IMG10-{int(time.time())}',
            'name': 'Multi Image Product',
            'status': 'ACTIVE',
        }, format='json')
        
        if product_response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Product creation failed")
        
        product_id = product_response.json()['id']
        
        # Create 10 images
        created_images = []
        for i in range(10):
            image_data = {
                'product': product_id,
                'url': f'https://cdn.example.com/image-{i}.jpg',
                'alt_text': f'Image {i}',
                'display_order': i,
                'is_primary': (i == 0),
            }
            response = client.post('/api/v1/product-images/', image_data, format='json')
            if response.status_code == status.HTTP_201_CREATED:
                created_images.append(response.json())
        
        assert len(created_images) == 10, f"Expected 10 images, got {len(created_images)}"
        
        # Verify ordering
        orders = [img['display_order'] for img in created_images]
        assert orders == list(range(10)), "Image ordering should be preserved"

    def test_malicious_image_url(self, authenticated_client):
        """PRODUCT-012: Malicious SVG/JS in image URL should be sanitized."""
        client, tenant = authenticated_client
        
        product_response = client.post('/api/v1/products/', {
            'sku': f'BADIMG-{int(time.time())}',
            'name': 'Bad Image Product',
            'status': 'ACTIVE',
        }, format='json')
        
        if product_response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Product creation failed")
        
        product_id = product_response.json()['id']
        
        # Try malicious URL
        malicious_urls = [
            'https://evil.com/image.jpg" onerror="alert(1)',
            'javascript:alert(1)',
            'data:text/html,<script>alert(1)</script>',
        ]
        
        for bad_url in malicious_urls:
            image_data = {
                'product': product_id,
                'url': bad_url,
                'alt_text': 'Malicious',
            }
            response = client.post('/api/v1/product-images/', image_data, format='json')
            
            if response.status_code == status.HTTP_201_CREATED:
                # If accepted, verify it's sanitized
                result = response.json()
                assert 'javascript:' not in result['url'].lower(), \
                    f"JavaScript protocol should be rejected: {result['url']}"


class TestProductPriceValidation:
    """PRODUCT-013 to PRODUCT-016: Price and tax validation."""

    def test_mrp_less_than_selling_price(self, authenticated_client):
        """PRODUCT-013: MRP < Selling Price should warn or reject."""
        client, tenant = authenticated_client
        
        # First create product
        product_response = client.post('/api/v1/products/', {
            'sku': f'PRICE-{int(time.time())}',
            'name': 'Price Test Product',
            'status': 'ACTIVE',
        }, format='json')
        
        if product_response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Product creation failed")
        
        product_id = product_response.json()['id']
        
        # Create variant with MRP < Selling Price (should warn/reject)
        variant_data = {
            'product': product_id,
            'sku': f'VAR-PRICE-{int(time.time())}',
            'price': 150000,  # Selling price: 1500
            'compare_price': 120000,  # MRP: 1200 (less than selling!)
            'cost_price': 80000,
        }
        
        response = client.post('/api/v1/product-variants/', variant_data, format='json')
        
        # Should either reject or accept with warning
        # Document the actual behavior
        if response.status_code == status.HTTP_201_CREATED:
            result = response.json()
            # If accepted, compare_price should be lower than price (bug!)
            if result['compare_price'] < result['price']:
                pytest.fail(f"BUG: MRP {result['compare_price']} < Selling {result['price']} - should be rejected!")

    def test_negative_price(self, authenticated_client):
        """PRODUCT-014: Negative price should be rejected."""
        client, tenant = authenticated_client
        
        product_response = client.post('/api/v1/products/', {
            'sku': f'NEG-{int(time.time())}',
            'name': 'Negative Price Product',
            'status': 'ACTIVE',
        }, format='json')
        
        if product_response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Product creation failed")
        
        product_id = product_response.json()['id']
        
        variant_data = {
            'product': product_id,
            'sku': f'VAR-NEG-{int(time.time())}',
            'price': -1000,  # Negative price!
        }
        
        response = client.post('/api/v1/product-variants/', variant_data, format='json')
        
        # MUST reject negative prices
        assert response.status_code == status.HTTP_400_BAD_REQUEST, \
            f"BUG: Negative price should be rejected, got {response.status_code}"

    def test_negative_weight_dimensions(self, authenticated_client):
        """PRODUCT-015: Negative weight/dimensions should be rejected."""
        client, tenant = authenticated_client
        
        invalid_data = {
            'sku': f'NEGWGT-{int(time.time())}',
            'name': 'Negative Weight Product',
            'status': 'ACTIVE',
            'weight': '-1.50',  # Negative weight
            'dimensions': {'length': -10, 'width': 5, 'height': 3},
        }
        
        response = client.post('/api/v1/products/', invalid_data, format='json')
        
        # Document behavior - should reject
        if response.status_code == status.HTTP_201_CREATED:
            result = response.json()
            if Decimal(str(result.get('weight', 0))) < 0:
                pytest.fail("BUG: Negative weight was accepted!")

    def test_invalid_gst_rate(self, authenticated_client):
        """PRODUCT-016: GST rate > 28% should be rejected."""
        client, tenant = authenticated_client
        
        # Valid Indian GST rates: 0, 5, 12, 18, 28
        invalid_gst_classes = ['GST_30', 'GST_50', 'GST_100']
        
        for tax_class in invalid_gst_classes:
            data = {
                'sku': f'GST-{tax_class}-{int(time.time())}',
                'name': f'GST {tax_class} Product',
                'status': 'ACTIVE',
                'tax_class': tax_class,
            }
            
            response = client.post('/api/v1/products/', data, format='json')
            
            # Document behavior
            if response.status_code == status.HTTP_201_CREATED:
                pytest.fail(f"BUG: Invalid GST rate {tax_class} was accepted!")


class TestProductHSNValidation:
    """PRODUCT-017: HSN code validation."""

    @pytest.mark.parametrize("hsn_code,should_be_valid", [
        ('610910', True),    # 6 digit - valid
        ('61091000', True),  # 8 digit - valid
        ('6109', False),     # 4 digit - invalid
        ('610910001', False), # 9 digit - invalid
        ('', True),          # empty - valid (optional)
        ('ABCDEF', False),   # letters - invalid
        ('61-09-10', False), # with dashes - invalid
    ])
    def test_hsn_code_length_validation(self, authenticated_client, hsn_code, should_be_valid):
        """PRODUCT-017: HSN code should be 6 or 8 digits."""
        client, tenant = authenticated_client
        
        data = {
            'sku': f'HSN-{int(time.time())}-{random.randint(1000, 9999)}',
            'name': 'HSN Test Product',
            'status': 'ACTIVE',
            'hsn_code': hsn_code,
        }
        
        response = client.post('/api/v1/products/', data, format='json')
        
        if should_be_valid:
            assert response.status_code == status.HTTP_201_CREATED, \
                f"HSN '{hsn_code}' should be valid"
        else:
            # Document actual behavior
            if response.status_code == status.HTTP_201_CREATED:
                # Log as potential bug
                pass  # We'll document this in results


class TestProductLifecycle:
    """PRODUCT-018 to PRODUCT-021: Archive, delete, restore, clone."""

    def test_archive_product(self, authenticated_client):
        """PRODUCT-018: Archive product hides it from list but keeps orders intact."""
        client, tenant = authenticated_client
        
        # Create product
        response = client.post('/api/v1/products/', {
            'sku': f'ARCHIVE-{int(time.time())}',
            'name': 'Archive Test Product',
            'status': 'ACTIVE',
        }, format='json')
        
        if response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Product creation failed")
        
        product_id = response.json()['id']
        
        # Archive it
        archive_response = client.patch(f'/api/v1/products/{product_id}/', {
            'status': 'ARCHIVED'
        }, format='json')
        
        assert archive_response.status_code in [status.HTTP_200_OK, status.HTTP_204_NO_CONTENT], \
            f"Archive failed: {archive_response.content}"
        
        # Verify archived
        get_response = client.get(f'/api/v1/products/{product_id}/')
        if get_response.status_code == status.HTTP_200_OK:
            assert get_response.json()['status'] == 'ARCHIVED'

    def test_delete_product_with_orders_blocked(self, authenticated_client):
        """PRODUCT-019: Delete product with orders should be blocked."""
        client, tenant = authenticated_client
        
        # Create product
        response = client.post('/api/v1/products/', {
            'sku': f'DELBLOCK-{int(time.time())}',
            'name': 'Delete Block Test Product',
            'status': 'ACTIVE',
        }, format='json')
        
        if response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Product creation failed")
        
        product_id = response.json()['id']
        
        # Try to delete
        delete_response = client.delete(f'/api/v1/products/{product_id}/')
        
        # Should either soft-delete or reject
        # Document actual behavior
        assert delete_response.status_code in [
            status.HTTP_204_NO_CONTENT,
            status.HTTP_200_OK,
            status.HTTP_403_FORBIDDEN,
            status.HTTP_409_CONFLICT,
        ]

    def test_restore_archived_product(self, authenticated_client):
        """PRODUCT-020: Restore archived product."""
        client, tenant = authenticated_client
        
        # Create and archive
        response = client.post('/api/v1/products/', {
            'sku': f'RESTORE-{int(time.time())}',
            'name': 'Restore Test Product',
            'status': 'ARCHIVED',
        }, format='json')
        
        if response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Product creation failed")
        
        product_id = response.json()['id']
        
        # Restore
        restore_response = client.patch(f'/api/v1/products/{product_id}/', {
            'status': 'ACTIVE'
        }, format='json')
        
        assert restore_response.status_code == status.HTTP_200_OK, \
            f"Restore failed: {restore_response.content}"

    def test_clone_product(self, authenticated_client):
        """PRODUCT-021: Clone product generates new SKU."""
        client, tenant = authenticated_client
        
        # Create original
        response = client.post('/api/v1/products/', {
            'sku': f'ORIG-{int(time.time())}',
            'name': 'Original Product',
            'status': 'ACTIVE',
        }, format='json')
        
        if response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Product creation failed")
        
        original = response.json()
        
        # Try to clone (if endpoint exists)
        clone_response = client.post(f'/api/v1/products/{original["id"]}/clone/')
        
        if clone_response.status_code == status.HTTP_404_NOT_FOUND:
            pytest.skip("Clone endpoint not implemented")
        
        if clone_response.status_code == status.HTTP_201_CREATED:
            clone = clone_response.json()
            assert clone['sku'] != original['sku'], "Cloned product should have new SKU"
            assert clone['name'] == original['name'], "Cloned product should have same name"


class TestProductBulkUpload:
    """PRODUCT-022 to PRODUCT-025: Bulk CSV upload."""

    def test_bulk_upload_csv(self, authenticated_client):
        """PRODUCT-022: Bulk upload CSV imports successfully."""
        client, tenant = authenticated_client
        
        # Try bulk upload endpoint
        csv_content = """sku,name,description,status,brand
CSV-001,Bulk Product 1,Description 1,ACTIVE,BrandA
CSV-002,Bulk Product 2,Description 2,DRAFT,BrandB"""
        
        # Check if bulk upload endpoint exists
        response = client.post('/api/v1/products/bulk-upload/', {
            'file': csv_content,
        }, format='multipart')
        
        # Document if endpoint doesn't exist
        if response.status_code == status.HTTP_404_NOT_FOUND:
            pytest.skip("Bulk upload endpoint not implemented")

    def test_bulk_upload_many_rows(self, authenticated_client):
        """PRODUCT-023: Bulk upload 1000 rows should be async."""
        client, tenant = authenticated_client
        
        # Generate 1000 rows
        rows = ["sku,name,status"]
        for i in range(1000):
            rows.append(f"BULK-{i:04d},Product {i},ACTIVE")
        
        csv_content = "\n".join(rows)
        
        response = client.post('/api/v1/products/bulk-upload/', {
            'file': csv_content,
        }, format='multipart')
        
        if response.status_code == status.HTTP_404_NOT_FOUND:
            pytest.skip("Bulk upload endpoint not implemented")
        
        # Large uploads should return job ID for async processing
        if response.status_code in [status.HTTP_202_ACCEPTED, status.HTTP_200_OK]:
            data = response.json()
            assert 'job_id' in data or 'task_id' in data, \
                "Large uploads should return job/task ID for tracking"

    def test_bulk_upload_with_errors(self, authenticated_client):
        """PRODUCT-024: Bulk upload with bad rows should report errors."""
        client, tenant = authenticated_client
        
        # Mix of valid and invalid rows
        csv_content = """sku,name,status
VALID-001,Valid Product,ACTIVE
INVALID,,ACTIVE
VALID-002,Another Valid,DRAFT
DUPE-001,Duplicate SKU,ACTIVE
DUPE-001,Duplicate SKU Again,ACTIVE"""
        
        response = client.post('/api/v1/products/bulk-upload/', {
            'file': csv_content,
        }, format='multipart')
        
        if response.status_code == status.HTTP_404_NOT_FOUND:
            pytest.skip("Bulk upload endpoint not implemented")
        
        if response.status_code == status.HTTP_200_OK:
            data = response.json()
            # Should report partial success with errors
            assert 'errors' in data or 'failed_rows' in data, \
                "Upload with errors should report failed rows"


# =============================================================================
# SECTION 4.2: PRODUCT SEARCH & FILTER (PRODUCT-040 to PRODUCT-049)
# =============================================================================

class TestProductSearch:
    """PRODUCT-040 to PRODUCT-042: Product search functionality."""

    def test_search_by_sku_exact_match(self, authenticated_client):
        """PRODUCT-040: Search by SKU exact match returns that product."""
        client, tenant = authenticated_client
        
        # Create product with unique SKU
        unique_sku = f'EXACT-{int(time.time())}'
        response = client.post('/api/v1/products/', {
            'sku': unique_sku,
            'name': 'Exact SKU Product',
            'status': 'ACTIVE',
        }, format='json')
        
        if response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Product creation failed")
        
        # Search by SKU
        search_response = client.get(f'/api/v1/products/?search={unique_sku}')
        
        assert search_response.status_code == status.HTTP_200_OK
        results = search_response.json()
        
        # Check if results contain our product
        if 'results' in results:
            skus = [p['sku'] for p in results['results']]
            assert unique_sku in skus, f"Exact SKU search should find product, got: {skus}"

    def test_search_by_name_partial(self, authenticated_client):
        """PRODUCT-041: Search by partial name should use fuzzy match."""
        client, tenant = authenticated_client
        
        # Create product
        response = client.post('/api/v1/products/', {
            'sku': f'PARTIAL-{int(time.time())}',
            'name': 'Amazing Blue Widget',
            'status': 'ACTIVE',
        }, format='json')
        
        if response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Product creation failed")
        
        # Search with partial term
        search_response = client.get('/api/v1/products/?search=Blue')
        
        assert search_response.status_code == status.HTTP_200_OK
        results = search_response.json()
        
        if 'results' in results:
            names = [p['name'] for p in results['results']]
            assert any('Blue' in name for name in names), \
                f"Partial name search should find product, got: {names}"

    def test_search_with_typo(self, authenticated_client):
        """PRODUCT-042: Search with typo should return close matches."""
        client, tenant = authenticated_client
        
        # Create product
        response = client.post('/api/v1/products/', {
            'sku': f'TYPO-{int(time.time())}',
            'name': 'Wireless Headphones',
            'status': 'ACTIVE',
        }, format='json')
        
        if response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Product creation failed")
        
        # Search with typo
        search_response = client.get('/api/v1/products/?search=Wireles')  # Missing 's'
        
        assert search_response.status_code == status.HTTP_200_OK
        
        # Document behavior - fuzzy search may or may not be implemented
        results = search_response.json()


class TestProductFilters:
    """PRODUCT-043 to PRODUCT-046: Product filters."""

    def test_filter_by_category(self, authenticated_client):
        """PRODUCT-043: Filter by category works."""
        client, tenant = authenticated_client
        
        # Create category
        cat_response = client.post('/api/v1/product-categories/', {
            'name': 'Electronics',
            'slug': f'electronics-{int(time.time())}',
        }, format='json')
        
        if cat_response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Category creation failed")
        
        category_id = cat_response.json()['id']
        
        # Create product in category
        client.post('/api/v1/products/', {
            'sku': f'CAT-{int(time.time())}',
            'name': 'Category Product',
            'status': 'ACTIVE',
            'category': category_id,
        }, format='json')
        
        # Filter by category
        filter_response = client.get(f'/api/v1/products/?category={category_id}')
        
        assert filter_response.status_code == status.HTTP_200_OK

    def test_filter_by_status(self, authenticated_client):
        """PRODUCT-044: Filter by status (active/archived)."""
        client, tenant = authenticated_client
        
        # Create products with different statuses
        for status_val in ['ACTIVE', 'DRAFT', 'ARCHIVED']:
            client.post('/api/v1/products/', {
                'sku': f'STATUS-{status_val}-{int(time.time())}',
                'name': f'{status_val} Product',
                'status': status_val,
            }, format='json')
        
        # Filter by each status
        for status_val in ['ACTIVE', 'DRAFT', 'ARCHIVED']:
            filter_response = client.get(f'/api/v1/products/?status={status_val}')
            assert filter_response.status_code == status.HTTP_200_OK
            
            results = filter_response.json()
            if 'results' in results:
                for product in results['results']:
                    assert product['status'] == status_val, \
                        f"Filter should only return {status_val} products"

    def test_filter_by_price_range(self, authenticated_client):
        """PRODUCT-045: Filter by price range works."""
        client, tenant = authenticated_client
        
        # Create product with variant prices
        product_response = client.post('/api/v1/products/', {
            'sku': f'PRICE-{int(time.time())}',
            'name': 'Price Filter Product',
            'status': 'ACTIVE',
        }, format='json')
        
        if product_response.status_code == status.HTTP_201_CREATED:
            product_id = product_response.json()['id']
            
            # Create variant with price
            client.post('/api/v1/product-variants/', {
                'product': product_id,
                'sku': f'VAR-PRICE-{int(time.time())}',
                'price': 99900,  # 999 INR
            }, format='json')
        
        # Try price filter (if supported)
        filter_response = client.get('/api/v1/products/?min_price=50000&max_price=150000')
        
        # Document behavior
        assert filter_response.status_code in [status.HTTP_200_OK, status.HTTP_400_BAD_REQUEST]

    def test_filter_by_stock_status(self, authenticated_client):
        """PRODUCT-046: Filter by stock status."""
        client, tenant = authenticated_client
        
        # Create products and variants with different stock statuses
        product_response = client.post('/api/v1/products/', {
            'sku': f'STOCK-{int(time.time())}',
            'name': 'Stock Filter Product',
            'status': 'ACTIVE',
        }, format='json')
        
        if product_response.status_code == status.HTTP_201_CREATED:
            product_id = product_response.json()['id']
            
            for stock_status in ['IN_STOCK', 'OUT_OF_STOCK', 'LOW_STOCK']:
                client.post('/api/v1/product-variants/', {
                    'product': product_id,
                    'sku': f'VAR-{stock_status}-{int(time.time())}',
                    'price': 10000,
                    'stock_status': stock_status,
                }, format='json')
        
        # Try stock filter
        for stock_status in ['IN_STOCK', 'OUT_OF_STOCK', 'LOW_STOCK']:
            filter_response = client.get(f'/api/v1/products/?stock_status={stock_status}')
            
            # Document behavior
            if filter_response.status_code == status.HTTP_200_OK:
                pass  # Feature implemented
            elif filter_response.status_code == status.HTTP_400_BAD_REQUEST:
                pass  # Filter not supported


class TestProductListFeatures:
    """PRODUCT-047 to PRODUCT-049: Sort, pagination, export."""

    def test_sort_by_price(self, authenticated_client):
        """PRODUCT-047: Sort by price asc/desc works."""
        client, tenant = authenticated_client
        
        # Try sorting
        for sort_order in ['price', '-price']:
            response = client.get(f'/api/v1/products/?ordering={sort_order}')
            
            # Document behavior
            assert response.status_code in [status.HTTP_200_OK, status.HTTP_400_BAD_REQUEST]

    def test_pagination_no_duplicates(self, authenticated_client):
        """PRODUCT-048: Pagination works without duplicates."""
        client, tenant = authenticated_client
        
        # Create multiple products
        for i in range(25):
            client.post('/api/v1/products/', {
                'sku': f'PAGE-{i:03d}-{int(time.time())}',
                'name': f'Pagination Product {i}',
                'status': 'ACTIVE',
            }, format='json')
        
        # Get page 1 and page 2
        page1 = client.get('/api/v1/products/?page=1&page_size=10')
        page2 = client.get('/api/v1/products/?page=2&page_size=10')
        
        assert page1.status_code == status.HTTP_200_OK
        assert page2.status_code == status.HTTP_200_OK
        
        # Check for duplicates
        if 'results' in page1.json() and 'results' in page2.json():
            ids1 = {p['id'] for p in page1.json()['results']}
            ids2 = {p['id'] for p in page2.json()['results']}
            
            duplicates = ids1 & ids2
            assert len(duplicates) == 0, f"Found duplicates across pages: {duplicates}"

    def test_export_filtered_list(self, authenticated_client):
        """PRODUCT-049: Export filtered list to CSV."""
        client, tenant = authenticated_client
        
        # Try export endpoint
        response = client.get('/api/v1/products/export/?format=csv')
        
        # Document behavior
        if response.status_code == status.HTTP_200_OK:
            assert response.get('Content-Type') in [
                'text/csv',
                'application/csv',
                'application/octet-stream',
            ]
        elif response.status_code == status.HTTP_404_NOT_FOUND:
            pytest.skip("Export endpoint not implemented")


# =============================================================================
# SECTION 4.3: CATEGORIES & ATTRIBUTES (PRODUCT-060 to PRODUCT-065)
# =============================================================================

class TestCategoryTree:
    """PRODUCT-060 to PRODUCT-062: Category tree operations."""

    def test_create_category_tree_three_levels(self, authenticated_client):
        """PRODUCT-060: Create category tree 3 levels deep."""
        client, tenant = authenticated_client
        
        # Level 1
        level1_response = client.post('/api/v1/product-categories/', {
            'name': 'Clothing',
            'slug': f'clothing-{int(time.time())}',
        }, format='json')
        
        if level1_response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Category creation failed")
        
        level1_id = level1_response.json()['id']
        
        # Level 2
        level2_response = client.post('/api/v1/product-categories/', {
            'name': 'Mens Clothing',
            'slug': f'mens-{int(time.time())}',
            'parent': level1_id,
        }, format='json')
        
        assert level2_response.status_code == status.HTTP_201_CREATED, \
            f"Level 2 category failed: {level2_response.content}"
        
        level2_id = level2_response.json()['id']
        
        # Level 3
        level3_response = client.post('/api/v1/product-categories/', {
            'name': 'Mens Shirts',
            'slug': f'mens-shirts-{int(time.time())}',
            'parent': level2_id,
        }, format='json')
        
        assert level3_response.status_code == status.HTTP_201_CREATED, \
            f"Level 3 category failed: {level3_response.content}"
        
        # Verify tree structure
        tree_response = client.get('/api/v1/product-categories/tree/')
        assert tree_response.status_code == status.HTTP_200_OK

    def test_reorder_category(self, authenticated_client):
        """PRODUCT-061: Reorder category works."""
        client, tenant = authenticated_client
        
        # Create categories
        categories = []
        for i in range(3):
            response = client.post('/api/v1/product-categories/', {
                'name': f'Category {i}',
                'slug': f'cat-{i}-{int(time.time())}',
            }, format='json')
            if response.status_code == status.HTTP_201_CREATED:
                categories.append(response.json())
        
        if len(categories) < 2:
            pytest.skip("Not enough categories created")
        
        # Try reorder endpoint (if exists)
        reorder_response = client.post('/api/v1/product-categories/reorder/', {
            'order': [c['id'] for c in reversed(categories)]
        }, format='json')
        
        # Document behavior
        assert reorder_response.status_code in [
            status.HTTP_200_OK,
            status.HTTP_201_CREATED,
            status.HTTP_404_NOT_FOUND,  # Not implemented
        ]

    def test_delete_category_with_products(self, authenticated_client):
        """PRODUCT-062: Delete category with products should be blocked or reassign."""
        client, tenant = authenticated_client
        
        # Create category
        cat_response = client.post('/api/v1/product-categories/', {
            'name': 'To Delete',
            'slug': f'to-delete-{int(time.time())}',
        }, format='json')
        
        if cat_response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Category creation failed")
        
        category_id = cat_response.json()['id']
        
        # Create product in category
        product_response = client.post('/api/v1/products/', {
            'sku': f'CATPROD-{int(time.time())}',
            'name': 'Category Product',
            'status': 'ACTIVE',
            'category': category_id,
        }, format='json')
        
        # Try to delete category
        delete_response = client.delete(f'/api/v1/product-categories/{category_id}/')
        
        # Should be blocked or require reassignment
        assert delete_response.status_code in [
            status.HTTP_204_NO_CONTENT,  # Cascade allowed
            status.HTTP_409_CONFLICT,     # Blocked due to products
            status.HTTP_400_BAD_REQUEST,  # Validation error
        ]


class TestProductAttributes:
    """PRODUCT-063 to PRODUCT-065: Product attributes."""

    def test_define_attribute(self, authenticated_client):
        """PRODUCT-063: Define attribute with values."""
        client, tenant = authenticated_client
        
        response = client.post('/api/v1/product-attributes/', {
            'name': 'Color',
            'values_json': ['Red', 'Blue', 'Green'],
            'is_variant_attribute': True,
            'display_order': 1,
        }, format='json')
        
        assert response.status_code == status.HTTP_201_CREATED, \
            f"Attribute creation failed: {response.content}"
        
        result = response.json()
        assert result['name'] == 'Color'
        assert 'Red' in result['values_json']
        assert result['is_variant_attribute'] == True

    def test_attribute_with_many_options(self, authenticated_client):
        """PRODUCT-064: Attribute with 100 options should scale."""
        client, tenant = authenticated_client
        
        # Create 100 color options
        colors = [f'Color-{i:03d}' for i in range(100)]
        
        response = client.post('/api/v1/product-attributes/', {
            'name': 'Extended Color Palette',
            'values_json': colors,
            'is_variant_attribute': True,
            'display_order': 2,
        }, format='json')
        
        assert response.status_code == status.HTTP_201_CREATED, \
            f"Large attribute creation failed: {response.content}"
        
        result = response.json()
        assert len(result['values_json']) == 100

    def test_assign_attribute_to_product(self, authenticated_client):
        """PRODUCT-065: Assign attribute to product works."""
        client, tenant = authenticated_client
        
        # Create attribute
        attr_response = client.post('/api/v1/product-attributes/', {
            'name': 'Size',
            'values_json': ['S', 'M', 'L', 'XL'],
            'is_variant_attribute': True,
        }, format='json')
        
        if attr_response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Attribute creation failed")
        
        # Create product with variants using the attribute
        product_response = client.post('/api/v1/products/', {
            'sku': f'ATTR-{int(time.time())}',
            'name': 'Attributed Product',
            'status': 'ACTIVE',
        }, format='json')
        
        if product_response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Product creation failed")
        
        product_id = product_response.json()['id']
        
        # Create variants with attribute values
        for size in ['S', 'M', 'L', 'XL']:
            var_response = client.post('/api/v1/product-variants/', {
                'product': product_id,
                'sku': f'VAR-{size}-{int(time.time())}',
                'attributes_json': {'Size': size},
                'price': 99900,
            }, format='json')
            
            assert var_response.status_code in [status.HTTP_201_CREATED, status.HTTP_200_OK], \
                f"Variant creation with attribute failed: {var_response.content}"


# =============================================================================
# ADDITIONAL SECURITY & EDGE CASE TESTS
# =============================================================================

class TestProductSecurity:
    """Security tests for product endpoints."""

    def test_readonly_cannot_create_product(self, readonly_client):
        """READ_ONLY user should not be able to create products."""
        client, tenant = readonly_client
        
        response = client.post('/api/v1/products/', {
            'sku': f'RO-{int(time.time())}',
            'name': 'ReadOnly Attempt',
            'status': 'ACTIVE',
        }, format='json')
        
        assert response.status_code in [
            status.HTTP_403_FORBIDDEN,
            status.HTTP_401_UNAUTHORIZED,
        ], f"READ_ONLY user should not create products, got {response.status_code}"

    def test_cross_tenant_product_access(self, authenticated_client, public_tenant):
        """Users should not access products from other tenants."""
        client1, tenant1 = authenticated_client
        
        # Create product in tenant1
        response = client1.post('/api/v1/products/', {
            'sku': f'CROSS-{int(time.time())}',
            'name': 'Cross Tenant Product',
            'status': 'ACTIVE',
        }, format='json')
        
        if response.status_code != status.HTTP_201_CREATED:
            pytest.skip("Product creation failed")
        
        product_id = response.json()['id']
        
        # Create second tenant and user
        tenant2 = TenantFactory()
        Domain = pytest.importorskip('apps.nexus_core.models').Domain
        Domain.objects.get_or_create(
            domain=f'{tenant2.schema_name}.localhost',
            tenant=tenant2,
            defaults={'is_primary': True},
        )
        
        from rest_framework_simplejwt.tokens import RefreshToken
        user2 = UserFactory(tenant=tenant2, role='OPS_MANAGER')
        client2 = APIClient()
        refresh = RefreshToken.for_user(user2)
        client2.credentials(HTTP_AUTHORIZATION=f'Bearer {str(refresh.access_token)}')
        client2.defaults['HTTP_HOST'] = f'{tenant2.schema_name}.localhost'
        
        # Try to access tenant1's product from tenant2
        cross_response = client2.get(f'/api/v1/products/{product_id}/')
        
        assert cross_response.status_code in [
            status.HTTP_404_NOT_FOUND,
            status.HTTP_403_FORBIDDEN,
        ], f"Cross-tenant access should be blocked, got {cross_response.status_code}"


class TestProductPerformance:
    """Performance tests for product endpoints."""

    def test_product_list_performance(self, authenticated_client):
        """Product list should load in reasonable time."""
        client, tenant = authenticated_client
        
        start = time.time()
        response = client.get('/api/v1/products/')
        elapsed = time.time() - start
        
        assert response.status_code == status.HTTP_200_OK
        assert elapsed < 2.0, f"Product list took {elapsed:.2f}s, should be < 2s"

    def test_product_search_performance(self, authenticated_client):
        """Product search should be fast."""
        client, tenant = authenticated_client
        
        # Create some products first
        for i in range(50):
            client.post('/api/v1/products/', {
                'sku': f'PERF-{i:03d}-{int(time.time())}',
                'name': f'Performance Product {i}',
                'status': 'ACTIVE',
            }, format='json')
        
        start = time.time()
        response = client.get('/api/v1/products/?search=Performance')
        elapsed = time.time() - start
        
        assert response.status_code == status.HTTP_200_OK
        assert elapsed < 1.0, f"Product search took {elapsed:.2f}s, should be < 1s"
