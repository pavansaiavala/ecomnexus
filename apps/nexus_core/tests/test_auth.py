import pytest
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from .factories import TenantFactory, UserFactory

pytestmark = pytest.mark.django_db


class TestAuthLogin:

    def test_login_returns_tokens(self, public_tenant):
        tenant = TenantFactory()
        UserFactory(
            tenant=tenant,
            email='auth_login@nexus.test',
            password='securepass123',
            role='OWNER',
        )
        client = APIClient()
        response = client.post('/api/auth/login/', {
            'email': 'auth_login@nexus.test',
            'password': 'securepass123',
        })
        assert response.status_code == 200
        assert 'access' in response.data
        assert 'refresh' in response.data

    def test_jwt_contains_custom_claims(self, public_tenant):
        tenant = TenantFactory()
        UserFactory(
            tenant=tenant,
            email='auth_claims@nexus.test',
            password='securepass123',
            role='OWNER',
        )
        client = APIClient()
        response = client.post('/api/auth/login/', {
            'email': 'auth_claims@nexus.test',
            'password': 'securepass123',
        })
        token = AccessToken(response.data['access'])
        assert token['tenant_id'] == str(tenant.id)
        assert token['role'] == 'OWNER'
        assert token['email'] == 'auth_claims@nexus.test'

    def test_login_wrong_password_returns_401(self, public_tenant):
        tenant = TenantFactory()
        UserFactory(
            tenant=tenant,
            email='auth_wrong@nexus.test',
            password='securepass123',
        )
        client = APIClient()
        response = client.post('/api/auth/login/', {
            'email': 'auth_wrong@nexus.test',
            'password': 'wrongpassword',
        })
        assert response.status_code == 401


class TestAuthRefresh:

    def test_refresh_returns_new_access_token(self, public_tenant):
        tenant = TenantFactory()
        UserFactory(
            tenant=tenant,
            email='auth_refresh@nexus.test',
            password='securepass123',
        )
        client = APIClient()
        login_response = client.post('/api/auth/login/', {
            'email': 'auth_refresh@nexus.test',
            'password': 'securepass123',
        })
        refresh_token = login_response.data['refresh']

        refresh_response = client.post('/api/auth/refresh/', {
            'refresh': refresh_token,
        })
        assert refresh_response.status_code == 200
        assert 'access' in refresh_response.data


class TestCurrentUser:

    def test_me_returns_user_data(self, public_tenant):
        tenant = TenantFactory()
        UserFactory(
            tenant=tenant,
            email='auth_me@nexus.test',
            password='securepass123',
            first_name='Test',
            last_name='User',
            role='OWNER',
        )
        client = APIClient()
        login_response = client.post('/api/auth/login/', {
            'email': 'auth_me@nexus.test',
            'password': 'securepass123',
        })
        access_token = login_response.data['access']

        client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')
        response = client.get('/api/auth/me/')

        assert response.status_code == 200
        assert response.data['user']['email'] == 'auth_me@nexus.test'
        assert response.data['user']['first_name'] == 'Test'
        assert response.data['tenant'] is not None
        assert response.data['tenant']['name'] == tenant.name
