import pytest

from apps.nexus_core.managers import clear_current_tenant
from apps.nexus_core.models import Domain, Tenant


@pytest.fixture(autouse=True)
def cleanup_thread_local():
    """Ensure thread-local tenant is cleared after every test."""
    yield
    clear_current_tenant()


@pytest.fixture
def public_tenant(db):
    """Create the public tenant required by django-tenants.

    Also creates a domain for 'testserver' so Django test client requests
    are properly routed by TenantMainMiddleware.
    """
    tenant, _ = Tenant.objects.get_or_create(
        schema_name='public',
        defaults={
            'name': 'Public',
            'plan': 'STARTER',
            'region': 'INDIA',
        }
    )
    Domain.objects.get_or_create(
        domain='testserver',
        tenant=tenant,
        defaults={'is_primary': True},
    )
    Domain.objects.get_or_create(
        domain='localhost',
        tenant=tenant,
        defaults={'is_primary': False},
    )
    return tenant
