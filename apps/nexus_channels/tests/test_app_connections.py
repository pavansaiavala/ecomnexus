"""
Tests for App Connections API endpoints.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from unittest.mock import MagicMock, patch

from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase, APIClient

from apps.nexus_channels.catalog import CHANNEL_CATALOG, get_channel_metadata, to_dict
from apps.nexus_channels.models import (
    CHANNEL_CODES,
    ChannelConnection,
    ChannelPushLog,
    ChannelWebhookLog,
    SyncJob,
)
from apps.nexus_channels.tests.factories import (
    ChannelConnectionFactory,
    SyncJobFactory,
)
from apps.nexus_core.models import Tenant, User
from apps.nexus_core.tests.factories import TenantFactory, UserFactory


class ChannelCatalogTests(APITestCase):
    """Tests for channel catalog endpoints."""

    def setUp(self):
        self.tenant = TenantFactory()
        self.user = UserFactory(tenant=self.tenant, role='IT_ADMIN')
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def test_list_channel_catalog(self):
        """Test that channel catalog returns all supported channels."""
        response = self.client.get('/api/channels/catalog/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('channels', response.data)
        self.assertIn('total', response.data)
        self.assertEqual(response.data['total'], len(CHANNEL_CATALOG))

    def test_channel_catalog_structure(self):
        """Test that each channel has required fields."""
        response = self.client.get('/api/channels/catalog/')
        channels = response.data['channels']

        for channel in channels:
            self.assertIn('code', channel)
            self.assertIn('name', channel)
            self.assertIn('description', channel)
            self.assertIn('auth_type', channel)
            self.assertIn('icon', channel)
            self.assertIn('capabilities', channel)
            self.assertIn('credential_fields', channel)

    def test_get_specific_channel(self):
        """Test retrieving metadata for a specific channel."""
        response = self.client.get('/api/channels/catalog/SHOPIFY/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['code'], 'SHOPIFY')
        self.assertEqual(response.data['name'], 'Shopify')

    def test_unknown_channel_returns_404(self):
        """Test that unknown channel returns 404."""
        response = self.client.get('/api/channels/catalog/UNKNOWN/')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_catalog_requires_authentication(self):
        """Test that catalog endpoints require authentication."""
        self.client.force_authenticate(user=None)
        response = self.client.get('/api/channels/catalog/')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class ConnectionValidationTests(APITestCase):
    """Tests for connection validation endpoint."""

    def setUp(self):
        self.tenant = TenantFactory()
        self.user = UserFactory(tenant=self.tenant, role='IT_ADMIN')
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    @patch('apps.nexus_channels.app_connections_views.get_adapter')
    def test_validate_credentials_success(self, mock_get_adapter):
        """Test successful credential validation."""
        mock_adapter_class = MagicMock()
        mock_adapter = MagicMock()
        mock_adapter.health_check.return_value = MagicMock(
            healthy=True,
            latency_ms=150,
            error=None,
            checked_at=timezone.now()
        )
        mock_adapter_class.return_value = mock_adapter
        mock_get_adapter.return_value = mock_adapter_class

        response = self.client.post('/api/channels/connections/validate/', {
            'channel_code': 'SHOPIFY',
            'credentials_plain': {
                'shop_url': 'test.myshopify.com',
                'api_key': 'test_key',
                'api_secret': 'test_secret',
            }
        })

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data['valid'])
        self.assertEqual(response.data['latency_ms'], 150)

    def test_validate_missing_credentials(self):
        """Test validation with missing credentials."""
        response = self.client.post('/api/channels/connections/validate/', {
            'channel_code': 'SHOPIFY',
            'credentials_plain': {}
        })

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_validate_unknown_channel(self):
        """Test validation with unknown channel."""
        response = self.client.post('/api/channels/connections/validate/', {
            'channel_code': 'UNKNOWN',
            'credentials_plain': {'key': 'value'}
        })

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class AppConnectionsCRUDTests(APITestCase):
    """Tests for App Connections CRUD operations."""

    def setUp(self):
        self.tenant = TenantFactory()
        self.admin_user = UserFactory(tenant=self.tenant, role='IT_ADMIN')
        self.regular_user = UserFactory(tenant=self.tenant, role='READ_ONLY')
        self.client = APIClient()
        self.client.force_authenticate(user=self.admin_user)

    def test_create_connection(self):
        """Test creating a new connection."""
        response = self.client.post('/api/channels/app-connections/', {
            'channel_code': 'SHOPIFY',
            'connection_name': 'test-store',
            'credentials_plain': {
                'shop_url': 'test.myshopify.com',
                'api_key': 'test_key',
                'api_secret': 'test_secret',
            },
            'status': 'ACTIVE',
        })

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['channel_code'], 'SHOPIFY')
        self.assertEqual(response.data['connection_name'], 'test-store')

    def test_list_connections(self):
        """Test listing connections."""
        # Create some connections
        ChannelConnectionFactory(tenant=self.tenant, channel_code='SHOPIFY')
        ChannelConnectionFactory(tenant=self.tenant, channel_code='FLIPKART')

        response = self.client.get('/api/channels/app-connections/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(len(response.data['results']), 2)

    def test_tenant_isolation(self):
        """Test that users can only see their tenant's connections."""
        other_tenant = TenantFactory()
        ChannelConnectionFactory(tenant=other_tenant, channel_code='SHOPIFY')
        own_connection = ChannelConnectionFactory(tenant=self.tenant, channel_code='FLIPKART')

        response = self.client.get('/api/channels/app-connections/')
        connection_ids = [c['id'] for c in response.data['results']]

        self.assertIn(str(own_connection.id), connection_ids)
        self.assertEqual(len(response.data['results']), 1)

    def test_update_connection(self):
        """Test updating a connection."""
        connection = ChannelConnectionFactory(tenant=self.tenant, channel_code='SHOPIFY')

        response = self.client.patch(f'/api/channels/app-connections/{connection.id}/', {
            'connection_name': 'updated-name',
            'config': {'auto_sync': True},
        })

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['connection_name'], 'updated-name')

    def test_disconnect_connection(self):
        """Test disconnecting (pausing) a connection."""
        connection = ChannelConnectionFactory(
            tenant=self.tenant,
            channel_code='SHOPIFY',
            status='ACTIVE'
        )

        response = self.client.post(f'/api/channels/app-connections/{connection.id}/disconnect/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['status'], 'disconnected')

        # Verify connection is paused
        connection.refresh_from_db()
        self.assertEqual(connection.status, 'PAUSED')

    def test_reconnect_connection(self):
        """Test reconnecting a paused connection."""
        connection = ChannelConnectionFactory(
            tenant=self.tenant,
            channel_code='SHOPIFY',
            status='PAUSED'
        )

        response = self.client.post(f'/api/channels/app-connections/{connection.id}/reconnect/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['status'], 'active')

        connection.refresh_from_db()
        self.assertEqual(connection.status, 'ACTIVE')

    def test_delete_connection(self):
        """Test deleting a connection."""
        connection = ChannelConnectionFactory(tenant=self.tenant, channel_code='SHOPIFY')
        connection_id = connection.id

        response = self.client.delete(f'/api/channels/app-connections/{connection.id}/')
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)

        self.assertFalse(ChannelConnection.objects.filter(id=connection_id).exists())


class SyncStatusTests(APITestCase):
    """Tests for sync status endpoint."""

    def setUp(self):
        self.tenant = TenantFactory()
        self.user = UserFactory(tenant=self.tenant, role='IT_ADMIN')
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        self.connection = ChannelConnectionFactory(
            tenant=self.tenant,
            channel_code='SHOPIFY',
            status='ACTIVE'
        )

    def test_sync_status_structure(self):
        """Test that sync status has required fields."""
        response = self.client.get(
            f'/api/channels/app-connections/{self.connection.id}/sync_status/'
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        data = response.data
        self.assertIn('connection_id', data)
        self.assertIn('channel_code', data)
        self.assertIn('status', data)
        self.assertIn('health_status', data)
        self.assertIn('webhook_health', data)
        self.assertIn('push_health', data)
        self.assertIn('entity_counts', data)

    def test_sync_status_recent_jobs(self):
        """Test that sync status includes recent jobs."""
        # Create some sync jobs
        SyncJobFactory(tenant=self.tenant, channel_code='SHOPIFY', sync_type='ORDER')
        SyncJobFactory(tenant=self.tenant, channel_code='SHOPIFY', sync_type='PRODUCT')

        response = self.client.get(
            f'/api/channels/app-connections/{self.connection.id}/sync_status/'
        )

        self.assertIn('recent_jobs', response.data)
        self.assertGreaterEqual(len(response.data['recent_jobs']), 2)


class TenantConnectionsSummaryTests(APITestCase):
    """Tests for tenant connections summary endpoint."""

    def setUp(self):
        self.tenant = TenantFactory()
        self.user = UserFactory(tenant=self.tenant, role='IT_ADMIN')
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def test_summary_structure(self):
        """Test summary endpoint structure."""
        response = self.client.get('/api/channels/connections-summary/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        self.assertIn('channels', response.data)
        self.assertIn('total_connected', response.data)
        self.assertIn('total_channels', response.data)

    def test_summary_shows_connection_status(self):
        """Test that summary shows correct connection status."""
        # Create a connection
        ChannelConnectionFactory(tenant=self.tenant, channel_code='SHOPIFY', status='ACTIVE')

        response = self.client.get('/api/channels/connections-summary/')
        channels = response.data['channels']

        shopify_summary = next((c for c in channels if c['channel']['code'] == 'SHOPIFY'), None)
        self.assertIsNotNone(shopify_summary)
        self.assertEqual(shopify_summary['status'], 'connected')


class APIKeyScopeTests(APITestCase):
    """Tests for API key scope enforcement."""

    def setUp(self):
        self.tenant = TenantFactory()
        self.user = UserFactory(tenant=self.tenant, role='READ_ONLY')
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def test_read_only_can_view_catalog(self):
        """Test that read-only users can view channel catalog."""
        response = self.client.get('/api/channels/catalog/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_read_only_can_list_connections(self):
        """Test that read-only users can list connections."""
        response = self.client.get('/api/channels/app-connections/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_read_only_cannot_create_connection(self):
        """Test that read-only users cannot create connections."""
        response = self.client.post('/api/channels/app-connections/', {
            'channel_code': 'SHOPIFY',
            'connection_name': 'test',
            'credentials_plain': {'key': 'value'},
        })
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_read_only_can_view_sync_status(self):
        """Test that read-only users can view sync status."""
        connection = ChannelConnectionFactory(tenant=self.tenant, channel_code='SHOPIFY')
        response = self.client.get(
            f'/api/channels/app-connections/{connection.id}/sync_status/'
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)


class CatalogUtilTests(TestCase):
    """Tests for catalog utility functions."""

    def test_get_channel_metadata(self):
        """Test getting channel metadata."""
        metadata = get_channel_metadata('SHOPIFY')
        self.assertIsNotNone(metadata)
        self.assertEqual(metadata.code, 'SHOPIFY')
        self.assertEqual(metadata.name, 'Shopify')

    def test_get_unknown_channel_returns_none(self):
        """Test that unknown channel returns None."""
        metadata = get_channel_metadata('UNKNOWN')
        self.assertIsNone(metadata)

    def test_to_dict_structure(self):
        """Test that to_dict produces expected structure."""
        metadata = get_channel_metadata('SHOPIFY')
        data = to_dict(metadata)

        self.assertEqual(data['code'], 'SHOPIFY')
        self.assertEqual(data['name'], 'Shopify')
        self.assertIn('capabilities', data)
        self.assertIn('credential_fields', data)
        self.assertIn('oauth', data)

    def test_all_channels_have_required_fields(self):
        """Test that all defined channels have required fields."""
        for code, metadata in CHANNEL_CATALOG.items():
            self.assertTrue(hasattr(metadata, 'code'))
            self.assertTrue(hasattr(metadata, 'name'))
            self.assertTrue(hasattr(metadata, 'auth_type'))
            self.assertTrue(hasattr(metadata, 'capabilities'))
            self.assertTrue(hasattr(metadata, 'credential_fields'))
