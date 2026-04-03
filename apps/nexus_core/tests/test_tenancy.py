import pytest
from rest_framework.test import APIClient

from apps.nexus_core.managers import (
    clear_current_tenant,
    get_current_tenant,
    set_current_tenant,
)
from apps.nexus_core.models import TenantSettings

from .factories import TenantFactory, TenantSettingsFactory, UserFactory

pytestmark = pytest.mark.django_db


class TestTenantIsolation:

    def test_two_tenants_separate_schemas(self, public_tenant):
        tenant_a = TenantFactory(schema_name='tenant_alpha', name='Alpha Corp')
        tenant_b = TenantFactory(schema_name='tenant_beta', name='Beta Corp')

        assert tenant_a.schema_name != tenant_b.schema_name
        assert tenant_a.name == 'Alpha Corp'
        assert tenant_b.name == 'Beta Corp'

    def test_manager_scopes_to_current_tenant(self, public_tenant):
        tenant_a = TenantFactory()
        tenant_b = TenantFactory()

        TenantSettingsFactory(tenant=tenant_a, key='a_setting')
        TenantSettingsFactory(tenant=tenant_b, key='b_setting')

        set_current_tenant(tenant_a)
        a_settings = TenantSettings.objects.all()
        keys = [s.key for s in a_settings]
        assert 'a_setting' in keys
        assert 'b_setting' not in keys
        clear_current_tenant()

        set_current_tenant(tenant_b)
        b_settings = TenantSettings.objects.all()
        keys = [s.key for s in b_settings]
        assert 'b_setting' in keys
        assert 'a_setting' not in keys

    def test_user_cannot_access_other_tenant_data_via_api(self, public_tenant):
        tenant_a = TenantFactory()
        tenant_b = TenantFactory()

        UserFactory(
            tenant=tenant_a,
            email='usera_iso@nexus.test',
            password='testpass123',
            role='OWNER',
        )
        UserFactory(
            tenant=tenant_b,
            email='userb_iso@nexus.test',
            password='testpass123',
            role='OWNER',
        )

        client = APIClient()

        response = client.post('/api/auth/login/', {
            'email': 'usera_iso@nexus.test',
            'password': 'testpass123',
        })
        assert response.status_code == 200
        token_a = response.data['access']

        client.credentials(HTTP_AUTHORIZATION=f'Bearer {token_a}')
        response = client.get('/api/users/')
        assert response.status_code == 200

        user_emails = [u['email'] for u in response.data['results']]
        assert 'usera_iso@nexus.test' in user_emails
        assert 'userb_iso@nexus.test' not in user_emails


class TestTenantMiddleware:

    def test_middleware_sets_nexus_tenant(self, public_tenant):
        tenant = TenantFactory()
        UserFactory(
            tenant=tenant,
            email='middleware_test@nexus.test',
            password='testpass123',
            role='OWNER',
        )

        client = APIClient()
        response = client.post('/api/auth/login/', {
            'email': 'middleware_test@nexus.test',
            'password': 'testpass123',
        })
        token = response.data['access']

        client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')
        response = client.get('/api/auth/me/')
        assert response.status_code == 200
        assert response.data['tenant']['id'] == str(tenant.id)


class TestThreadLocalCleanup:

    def test_thread_local_cleared_after_request(self, public_tenant):
        tenant = TenantFactory()
        UserFactory(
            tenant=tenant,
            email='cleanup_test@nexus.test',
            password='testpass123',
            role='OWNER',
        )

        client = APIClient()
        response = client.post('/api/auth/login/', {
            'email': 'cleanup_test@nexus.test',
            'password': 'testpass123',
        })
        token = response.data['access']

        client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')
        client.get('/api/auth/me/')

        # After request completes, thread local should be cleared
        assert get_current_tenant() is None
