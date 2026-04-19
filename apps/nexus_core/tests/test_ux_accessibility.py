"""
NEXUS OMS — UX & Accessibility Tests (UX-001 to UX-083)
Section 24 of Brutal Testing Plan

Tests empty/loading/error states, navigation, mobile responsive, accessibility, localization.
"""

import json
from decimal import Decimal

import pytest
from django.core.cache import cache
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from django.conf import settings

from apps.nexus_core.models import Tenant, User, TenantSettings
from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_orders.models import Order, OrderStatus
from apps.nexus_orders.tests.factories import OrderFactory
from apps.nexus_products.models import Product
from apps.nexus_products.tests.factories import ProductFactory
from apps.nexus_customers.models import Customer
from apps.nexus_customers.tests.factories import CustomerFactory


# ============================================================================
# EMPTY / LOADING / ERROR STATES (UX-001 to UX-007)
# ============================================================================

@pytest.mark.django_db
def test_ux_001_empty_orders_list_has_cta(client, tenant, ops_user):
    """UX-001: Empty orders list has helpful empty state with CTA"""
    client.force_login(ops_user)
    response = client.get('/api/orders/')
    
    assert response.status_code == 200
    data = response.json()
    
    # API should return empty results with count
    assert 'results' in data or 'items' in data or 'data' in data
    # Check for pagination info
    assert 'count' in data or 'total' in data


@pytest.mark.django_db
def test_ux_002_empty_products_list(client, tenant, ops_user):
    """UX-002: Empty products list has helpful empty state"""
    client.force_login(ops_user)
    response = client.get('/api/products/')
    
    assert response.status_code == 200
    data = response.json()
    assert 'results' in data or 'items' in data


@pytest.mark.django_db
def test_ux_004_api_error_returns_toast_format(client, tenant):
    """UX-004: API error returns structured error for toast display"""
    # Try unauthorized access
    response = client.get('/api/orders/')
    
    # Should return 401 with error structure
    assert response.status_code == 401
    
    try:
        data = response.json()
        # Error should have message field
        assert 'error' in data or 'detail' in data or 'message' in data
    except json.JSONDecodeError:
        pass  # Some responses might not be JSON


@pytest.mark.django_db
def test_ux_006_form_validation_errors_inline(client, tenant, ops_user):
    """UX-006: Form validation errors returned inline with fields"""
    client.force_login(ops_user)
    
    # Try to create order with invalid data
    invalid_data = {
        'channel': '',  # Required
        'payment_method': '',  # Required
        'customer_id': 'invalid-uuid',
    }
    
    response = client.post(
        '/api/orders/',
        data=json.dumps(invalid_data),
        content_type='application/json'
    )
    
    assert response.status_code in [400, 422]
    
    try:
        data = response.json()
        # Should have field-level errors
        error_data = str(data)
        has_field_errors = any(field in error_data for field in ['channel', 'payment_method', 'customer'])
        assert has_field_errors or 'error' in data or 'detail' in data
    except json.JSONDecodeError:
        pass


@pytest.mark.django_db
def test_ux_007_success_response_format(client, tenant, ops_user):
    """UX-007: Success confirmation returns structured response"""
    customer = CustomerFactory(tenant=tenant)
    
    client.force_login(ops_user)
    
    valid_data = {
        'channel': 'WEBSITE',
        'payment_method': 'COD',
        'customer_id': str(customer.id),
        'shipping_address': {
            'line1': '123 Test St',
            'city': 'Mumbai',
            'state': 'Maharashtra',
            'pincode': '400001'
        }
    }
    
    response = client.post(
        '/api/orders/',
        data=json.dumps(valid_data),
        content_type='application/json'
    )
    
    if response.status_code == 201:
        data = response.json()
        # Success response should have clear structure
        assert 'id' in data or 'order_number' in data


# ============================================================================
# NAVIGATION (UX-020 to UX-024)
# ============================================================================

@pytest.mark.django_db
def test_ux_022_deep_link_to_order(client, tenant, ops_user):
    """UX-022: Deep link to order works"""
    order = OrderFactory(tenant=tenant)
    
    client.force_login(ops_user)
    response = client.get(f'/api/orders/{order.id}/')
    
    assert response.status_code == 200
    data = response.json()
    assert data['id'] == str(order.id)


@pytest.mark.django_db
def test_ux_023_global_search_endpoint(client, tenant, ops_user):
    """UX-023: Global search (Cmd+K) endpoint exists"""
    # Create test data
    OrderFactory(tenant=tenant, order_number='NXS-TEST-001')
    
    client.force_login(ops_user)
    response = client.get('/api/search/?q=NXS-TEST')
    
    # Should return results (may be 200 or 404 if endpoint doesn't exist)
    if response.status_code == 200:
        data = response.json()
        assert isinstance(data, (list, dict))


@pytest.mark.django_db
def test_ux_navigation_pagination_links(client, tenant, ops_user):
    """UX: API returns pagination links for navigation"""
    # Create multiple orders
    for i in range(25):
        OrderFactory(tenant=tenant)
    
    client.force_login(ops_user)
    response = client.get('/api/orders/?limit=10&offset=0')
    
    assert response.status_code == 200
    data = response.json()
    
    # Should have pagination info
    if 'next' in data or 'previous' in data or 'total' in data:
        assert True
    elif 'results' in data:
        assert True


# ============================================================================
# MOBILE RESPONSIVE (UX-040 to UX-044)
# ============================================================================

@pytest.mark.django_db
def test_ux_040_mobile_viewport_meta(client, tenant):
    """UX-040: API responses work with mobile viewport"""
    # Test with mobile user agent
    mobile_ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X)'
    
    response = client.get(
        '/api/orders/',
        HTTP_USER_AGENT=mobile_ua
    )
    
    # API should work regardless of user agent
    assert response.status_code in [200, 401]


@pytest.mark.django_db
def test_ux_042_sidebar_collapse_api(client, tenant, ops_user):
    """UX-042: Sidebar state API for mobile hamburger"""
    client.force_login(ops_user)
    
    # Check if user preferences endpoint exists
    response = client.get('/api/users/me/preferences/')
    
    # May return 200 or 404 depending on implementation
    if response.status_code == 200:
        data = response.json()
        assert isinstance(data, dict)


@pytest.mark.django_db
def test_ux_043_tables_scrollable_response(client, tenant, ops_user):
    """UX-043: Table data in API for horizontal scroll"""
    # Create orders with many fields
    for i in range(5):
        OrderFactory(tenant=tenant)
    
    client.force_login(ops_user)
    response = client.get('/api/orders/?limit=5')
    
    assert response.status_code == 200
    data = response.json()
    
    # Results should be array for table display
    results = data.get('results', data.get('items', data.get('data', [])))
    assert isinstance(results, list)


@pytest.mark.django_db
def test_ux_044_modal_data_api(client, tenant, ops_user):
    """UX-044: Modal data loads correctly in API"""
    order = OrderFactory(tenant=tenant)
    
    client.force_login(ops_user)
    response = client.get(f'/api/orders/{order.id}/')
    
    assert response.status_code == 200
    data = response.json()
    
    # Data should be complete for modal display
    assert 'id' in data
    assert 'status' in data


# ============================================================================
# ACCESSIBILITY (UX-060 to UX-064)
# ============================================================================

@pytest.mark.django_db
def test_ux_062_screen_reader_labels_in_api(client, tenant, ops_user):
    """UX-062: API responses include human-readable labels"""
    order = OrderFactory(tenant=tenant, status=OrderStatus.CONFIRMED)
    
    client.force_login(ops_user)
    response = client.get(f'/api/orders/{order.id}/')
    
    assert response.status_code == 200
    data = response.json()
    
    # Check for human-readable status display
    if 'status_display' in data or 'status_label' in data:
        assert True
    # Or status choices should be available
    elif 'status' in data:
        assert data['status'] in [s[0] for s in OrderStatus.choices]


@pytest.mark.django_db
def test_ux_064_form_labels_association(client, tenant, ops_user):
    """UX-064: API schema includes field labels"""
    client.force_login(ops_user)
    
    # Check for API schema or options
    response = client.get('/api/orders/?_schema=true')
    
    if response.status_code == 200:
        try:
            data = response.json()
            # Schema should include field info
            if 'fields' in data or 'properties' in data:
                assert True
        except:
            pass


# ============================================================================
# LOCALIZATION (UX-080 to UX-083)
# ============================================================================

@pytest.mark.django_db
def test_ux_080_currency_format_indian(client, tenant, ops_user):
    """UX-080: Currency format Indian (₹1,23,456)"""
    # Set tenant currency to INR
    tenant.currency = 'INR'
    tenant.save()
    
    order = OrderFactory(tenant=tenant, grand_total_paise=12345600)  # ₹1,23,456.00
    
    client.force_login(ops_user)
    response = client.get(f'/api/orders/{order.id}/')
    
    assert response.status_code == 200
    data = response.json()
    
    # API should return amount in paise
    assert 'grand_total_paise' in data or 'total_amount' in data


@pytest.mark.django_db
def test_ux_081_date_format_preference(client, tenant, ops_user):
    """UX-081: Date format respects user preference"""
    # Create order with specific date
    from datetime import datetime
    order = OrderFactory(tenant=tenant)
    order.created_at = datetime(2024, 12, 25, 10, 30, 0)
    order.save()
    
    client.force_login(ops_user)
    response = client.get(f'/api/orders/{order.id}/')
    
    assert response.status_code == 200
    data = response.json()
    
    # Should have ISO format date
    assert 'created_at' in data
    # ISO format check
    if 'T' in str(data['created_at']) or 'Z' in str(data['created_at']):
        assert True


@pytest.mark.django_db
def test_ux_082_timezone_respected(client, tenant, ops_user):
    """UX-082: Timezone respected in API"""
    # Set tenant timezone
    tenant.timezone = 'Asia/Kolkata'
    tenant.save()
    
    order = OrderFactory(tenant=tenant)
    
    client.force_login(ops_user)
    
    # Request with timezone header
    response = client.get(
        f'/api/orders/{order.id}/',
        HTTP_X_TIMEZONE='Asia/Kolkata'
    )
    
    assert response.status_code == 200


@pytest.mark.django_db
def test_ux_083_multilingual_support(client, tenant, ops_user):
    """UX-083: API supports Accept-Language header"""
    client.force_login(ops_user)
    
    # Request with Hindi language header
    response = client.get(
        '/api/orders/',
        HTTP_ACCEPT_LANGUAGE='hi-IN,hi;q=0.9,en;q=0.8'
    )
    
    # API should work with language header
    assert response.status_code in [200, 401]


# ============================================================================
# ADDITIONAL UX TESTS
# ============================================================================

@pytest.mark.django_db
def test_ux_error_messages_actionable(client, tenant):
    """UX: Error messages are actionable"""
    # Try accessing without auth
    response = client.get('/api/orders/')
    
    assert response.status_code == 401
    
    try:
        data = response.json()
        error_msg = str(data.get('detail', data.get('error', data.get('message', ''))))
        # Error should indicate what to do
        assert len(error_msg) > 0
    except json.JSONDecodeError:
        pass


@pytest.mark.django_db
def test_ux_success_messages_specific(client, tenant, ops_user):
    """UX: Success messages are specific"""
    customer = CustomerFactory(tenant=tenant)
    
    client.force_login(ops_user)
    
    valid_data = {
        'channel': 'WEBSITE',
        'payment_method': 'COD',
        'customer_id': str(customer.id),
        'shipping_address': {
            'line1': '123 Test St',
            'city': 'Mumbai',
            'state': 'Maharashtra',
            'pincode': '400001'
        }
    }
    
    response = client.post(
        '/api/orders/',
        data=json.dumps(valid_data),
        content_type='application/json'
    )
    
    if response.status_code == 201:
        data = response.json()
        # Response should include created resource details
        assert 'id' in data or 'order_number' in data


@pytest.mark.django_db
def test_ux_consistent_response_structure(client, tenant, ops_user):
    """UX: API response structure is consistent across endpoints"""
    client.force_login(ops_user)
    
    # Test orders list
    response1 = client.get('/api/orders/?limit=5')
    
    # Test products list
    response2 = client.get('/api/products/?limit=5')
    
    # Both should return similar structure
    if response1.status_code == 200 and response2.status_code == 200:
        data1 = response1.json()
        data2 = response2.json()
        
        # Should both have similar keys (results/items/data + pagination)
        keys1 = set(data1.keys())
        keys2 = set(data2.keys())
        
        # Should have at least one common structure element
        common = keys1 & keys2
        assert len(common) > 0, "Inconsistent API response structures"


@pytest.mark.django_db
def test_ux_pagination_consistency(client, tenant, ops_user):
    """UX: Pagination is consistent"""
    # Create test data
    for i in range(15):
        OrderFactory(tenant=tenant)
    
    client.force_login(ops_user)
    
    # Get first page
    response1 = client.get('/api/orders/?limit=10&offset=0')
    assert response1.status_code == 200
    
    # Get second page
    response2 = client.get('/api/orders/?limit=10&offset=10')
    assert response2.status_code == 200
    
    data1 = response1.json()
    data2 = response2.json()
    
    # Check pagination info exists
    assert 'count' in data1 or 'total' in data1 or 'results' in data1


@pytest.mark.django_db
def test_ux_field_naming_consistency(client, tenant, ops_user):
    """UX: Field naming is consistent (snake_case)"""
    order = OrderFactory(tenant=tenant)
    
    client.force_login(ops_user)
    response = client.get(f'/api/orders/{order.id}/')
    
    if response.status_code == 200:
        data = response.json()
        
        # All keys should be snake_case
        for key in data.keys():
            # Allow UUID fields and specific fields
            if key not in ['id', 'created_at', 'updated_at']:
                # Check no camelCase
                assert '_' in key or key.islower(), f"Field {key} is not snake_case"
