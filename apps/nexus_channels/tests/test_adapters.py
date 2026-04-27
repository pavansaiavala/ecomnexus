"""
Unit tests for channel adapters.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
from datetime import datetime
from unittest.mock import MagicMock, patch

from django.test import TestCase

from apps.nexus_channels.adapters.amazon_spapi import AmazonSPAPIAdapter
from apps.nexus_channels.adapters.base import ChannelAddress, ChannelCustomer, ChannelLineItem, ChannelOrder
from apps.nexus_channels.adapters.circuit_breaker import CircuitBreaker, CircuitState
from apps.nexus_channels.adapters.registry import get_adapter, list_adapters
from apps.nexus_channels.adapters.shopify import ShopifyAdapter
from apps.nexus_channels.adapters.whatsapp import WhatsAppAdapter


class TestAdapterRegistry(TestCase):
    def test_get_adapter_shopify(self):
        adapter = get_adapter('SHOPIFY')
        self.assertIsNotNone(adapter)
        self.assertEqual(adapter.channel_code, 'SHOPIFY')

    def test_get_adapter_amazon(self):
        adapter = get_adapter('AMAZON_SELLER')
        self.assertIsNotNone(adapter)
        self.assertEqual(adapter.channel_code, 'AMAZON_SELLER')

    def test_get_adapter_whatsapp(self):
        adapter = get_adapter('WHATSAPP')
        self.assertIsNotNone(adapter)
        self.assertEqual(adapter.channel_code, 'WHATSAPP')

    def test_get_adapter_stub(self):
        adapter = get_adapter('SNAPDEAL')
        self.assertIsNotNone(adapter)
        # Stubs raise on method calls
        with self.assertRaises(NotImplementedError):
            adapter(MagicMock()).fetch_order('123')

    def test_list_adapters(self):
        adapters = list_adapters()
        self.assertIn('SHOPIFY', adapters)
        self.assertIn('AMAZON_SELLER', adapters)
        self.assertIn('WHATSAPP', adapters)
        self.assertEqual(adapters['SHOPIFY'], 'implemented')
        self.assertEqual(adapters['SNAPDEAL'], 'stub')


class TestShopifyAdapter(TestCase):
    def setUp(self):
        self.connection = MagicMock()
        self.connection.tenant_id = 'test-tenant'
        self.connection.pk = 1
        self.connection.credentials = {
            'shop_domain': 'test-store.myshopify.com',
            'access_token': 'shpat_abc123',
            'api_version': '2026-01',
        }
        self.connection.webhook_secret = 'whsec_secret123'
        self.adapter = ShopifyAdapter(self.connection)

    def test_verify_webhook_valid(self):
        secret = 'whsec_secret123'
        body = b'{"test": "data"}'
        expected = base64.b64encode(
            hmac.new(secret.encode('utf-8'), body, hashlib.sha256).digest()
        ).decode('ascii')
        headers = {'X-Shopify-Hmac-Sha256': expected}
        self.assertTrue(self.adapter.verify_webhook(headers, body))

    def test_verify_webhook_invalid(self):
        headers = {'X-Shopify-Hmac-Sha256': 'invalid'}
        self.assertFalse(self.adapter.verify_webhook(headers, b'{}'))

    def test_parse_order_webhook(self):
        fixture_path = os.path.join(os.path.dirname(__file__), 'fixtures', 'shopify_order.json')
        with open(fixture_path) as f:
            payload = json.load(f)

        order = self.adapter.parse_order_webhook({'order': payload})
        self.assertEqual(order.channel_order_id, '5123456789012')
        self.assertEqual(order.order_number, '1001')
        self.assertEqual(order.customer.name, 'Rahul Sharma')
        self.assertEqual(order.customer.email, 'customer@example.com')
        self.assertEqual(order.shipping_address.city, 'Mumbai')
        self.assertEqual(order.shipping_address.pincode, '400001')
        self.assertEqual(len(order.line_items), 1)
        self.assertEqual(order.line_items[0].channel_sku, 'TSHIRT-BLU-M')
        self.assertEqual(order.line_items[0].quantity, 1)
        self.assertEqual(order.grand_total_paise, 104900)
        self.assertEqual(order.payment_status, 'paid')

    def test_base_url(self):
        self.assertEqual(
            self.adapter._base_url,
            'https://test-store.myshopify.com/admin/api/2026-01'
        )


class TestAmazonSPAPIAdapter(TestCase):
    def setUp(self):
        self.connection = MagicMock()
        self.connection.tenant_id = 'test-tenant'
        self.connection.pk = 2
        self.connection.credentials = {
            'client_id': 'amzn1.application.client.abc123',
            'client_secret': 'secret456',
            'aws_access_key': 'AKIAIOSFODNN7EXAMPLE',
            'aws_secret_key': 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
            'refresh_token': 'Atzr|IwEB...',
            'marketplace': 'IN',
            'seller_id': 'A1B2C3D4E5F6G7',
        }
        self.adapter = AmazonSPAPIAdapter(self.connection)

    def test_marketplace_config(self):
        self.assertEqual(self.adapter.marketplace_id, 'A21TJRUUN4KGV')
        self.assertEqual(self.adapter.region, 'eu')
        self.assertEqual(self.adapter.endpoint, 'https://sellingpartnerapi-eu.amazon.com')

    def test_parse_amazon_dt(self):
        dt = self.adapter._parse_amazon_dt('2024-01-15T10:30:00Z')
        self.assertEqual(dt.year, 2024)
        self.assertEqual(dt.month, 1)
        self.assertEqual(dt.day, 15)

    def test_sign_request(self):
        headers = self.adapter._sign_request(
            'GET', '/orders/v0/orders', query='limit=10', body=b''
        )
        self.assertIn('Authorization', headers)
        self.assertTrue(headers['Authorization'].startswith('AWS4-HMAC-SHA256'))
        self.assertIn('x-amz-date', headers)
        self.assertIn('x-amz-content-sha256', headers)


class TestWhatsAppAdapter(TestCase):
    def setUp(self):
        self.connection = MagicMock()
        self.connection.tenant_id = 'test-tenant'
        self.connection.pk = 3
        self.connection.credentials = {
            'access_token': 'EAABsbCS1iHgBA...',
            'phone_number_id': '123456789012345',
            'business_account_id': '987654321098765',
        }
        self.adapter = WhatsAppAdapter(self.connection)

    def test_channel_code(self):
        self.assertEqual(self.adapter.channel_code, 'WHATSAPP')

    def test_supports_flags(self):
        self.assertFalse(self.adapter.supports_inventory_push)
        self.assertFalse(self.adapter.supports_product_push)

    def test_send_text_message_payload(self):
        # Mock the _post method
        with patch.object(self.adapter, '_post') as mock_post:
            mock_post.return_value = MagicMock(status_code=200, json=lambda: {'messages': [{'id': 'msg123'}]})
            result = self.adapter.send_text_message('+919876543210', 'Hello!')
            self.assertTrue(result.success)
            mock_post.assert_called_once()
            payload = mock_post.call_args[0][1]
            self.assertEqual(payload['to'], '+919876543210')
            self.assertEqual(payload['type'], 'text')
            self.assertEqual(payload['text']['body'], 'Hello!')


class TestCircuitBreaker(TestCase):
    def setUp(self):
        self.connection = MagicMock()
        self.connection.tenant_id = 'test-tenant'
        self.connection.pk = 4
        self.cb = CircuitBreaker(self.connection)

    @patch('apps.nexus_channels.adapters.circuit_breaker.time')
    @patch('apps.nexus_channels.adapters.circuit_breaker.CircuitBreaker._redis')
    def test_closed_allows_request(self, mock_redis, mock_time):
        mock_redis.return_value = MagicMock()
        mock_redis.return_value.get.return_value = None
        self.assertTrue(self.cb.allow_request())

    @patch('apps.nexus_channels.adapters.circuit_breaker.time')
    def test_opens_after_failures(self, mock_time):
        mock_time.time.return_value = 1000
        cache = {}
        
        def mock_get(key):
            k = key.decode() if isinstance(key, bytes) else key
            val = cache.get(k)
            if val is None:
                return None
            return str(val).encode() if isinstance(val, str) else str(val).encode()
        
        def mock_incr(key):
            k = key.decode() if isinstance(key, bytes) else key
            cache[k] = cache.get(k, 0) + 1
            return cache[k]
        
        def mock_set(key, value, ttl=None):
            k = key.decode() if isinstance(key, bytes) else key
            cache[k] = value
        
        # Seed the failure window start
        cache['cb:test-tenant:4:failures:start'] = 1000
        
        mock_cache = MagicMock()
        mock_cache.get = mock_get
        mock_cache.incr = mock_incr
        mock_cache.set = mock_set
        mock_cache.delete = lambda *args: None
        mock_cache.expire = lambda *args: None
        
        with patch.object(self.cb, '_redis', return_value=mock_cache):
            # Record 5 failures
            for _ in range(5):
                self.cb.record_failure()

            # Should be OPEN
            self.assertFalse(self.cb.allow_request())
            status = self.cb.status()
            self.assertEqual(status.state, CircuitState.OPEN)
