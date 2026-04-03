import pytest

from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_customers.tests.factories import CustomerFactory
from apps.nexus_products.tests.factories import ProductFactory


@pytest.fixture
def tenant():
    """Create a test tenant."""
    return TenantFactory()


@pytest.fixture
def tenant_b():
    """Create a second test tenant for cross-tenant tests."""
    return TenantFactory()


@pytest.fixture
def user_factory():
    """Return a factory function for creating users."""
    def _create_user(**kwargs):
        return UserFactory(**kwargs)
    return _create_user


@pytest.fixture
def customer_factory():
    """Return a factory function for creating customers."""
    def _create_customer(**kwargs):
        return CustomerFactory(**kwargs)
    return _create_customer


@pytest.fixture
def product_factory():
    """Return a factory function for creating products."""
    def _create_product(**kwargs):
        return ProductFactory(**kwargs)
    return _create_product


@pytest.fixture
def auth_client(client, public_tenant):
    """Create an authenticated client with a valid user."""
    from rest_framework.test import APIClient
    from rest_framework_simplejwt.tokens import RefreshToken

    user = UserFactory(tenant=public_tenant)
    refresh = RefreshToken.for_user(user)

    api_client = APIClient()
    api_client.credentials(HTTP_AUTHORIZATION=f'Bearer {refresh.access_token}')
    api_client.tenant = public_tenant
    api_client.user = user

    return api_client
