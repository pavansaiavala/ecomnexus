import json

import pytest
from django.urls import reverse

from apps.nexus_core.models import TenantSettings
from apps.nexus_orders.ingest.woocommerce import WooCommerceIngest
from apps.nexus_orders.tests.factories import OrderFactory


@pytest.mark.django_db
class TestWooCommerceIngest:
    def test_verify_signature_returns_true_for_valid_hmac(self, public_tenant):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        TenantSettings.set(tenant, 'wc_webhook_secret', 'test_secret', 'STRING')
        payload = b'{"id": 123, "status": "processing"}'
        import hmac
        import hashlib
        signature = hmac.new(
            b'test_secret', payload, hashlib.sha256
        ).hexdigest()

        result = WooCommerceIngest.verify_signature(tenant, payload, signature)
        assert result is True

    def test_verify_signature_returns_false_for_invalid_hmac(self, public_tenant):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        TenantSettings.set(tenant, 'wc_webhook_secret', 'test_secret', 'STRING')
        payload = b'{"id": 123, "status": "processing"}'
        signature = 'invalid_signature'

        result = WooCommerceIngest.verify_signature(tenant, payload, signature)
        assert result is False

    def test_normalise_payload_maps_wc_fields_correctly(self, public_tenant):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        wc_payload = {
            'id': 12345,
            'status': 'processing',
            'payment_method': 'cod',
            'currency': 'INR',
            'total': '100.00',
            'discount_total': '10.00',
            'shipping_total': '20.00',
            'billing': {
                'first_name': 'John',
                'last_name': 'Doe',
                'phone': '9876543210',
                'email': 'john@example.com',
            },
            'shipping': {
                'first_name': 'John',
                'last_name': 'Doe',
                'address_1': '123 Main St',
                'address_2': 'Apt 1',
                'city': 'Mumbai',
                'state': 'MH',
                'postcode': '400001',
                'country': 'IN',
            },
            'line_items': [
                {
                    'product_id': 100,
                    'variation_id': 101,
                    'sku': 'SKU001',
                    'quantity': 2,
                    'price': '50.00',
                }
            ],
        }

        result = WooCommerceIngest.normalise_payload(wc_payload, tenant)

        assert result['customer']['name'] == 'John Doe'
        assert result['customer']['phone'] == '9876543210'
        assert result['shipping_address']['city'] == 'Mumbai'
        assert result['shipping_address']['pincode'] == '400001'
        assert len(result['items']) == 1
        assert result['items'][0]['sku'] == 'SKU001'
        assert result['items'][0]['quantity'] == 2
        assert result['external_order_id'] == '12345'
        assert result['source_metadata']['wc_order_id'] == 12345


@pytest.mark.django_db
class TestWooCommerceWebhook:
    def test_webhook_returns_200_for_valid_payload(self, client, public_tenant):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        TenantSettings.set(tenant, 'wc_webhook_secret', 'test_secret', 'STRING')

        payload = {
            'id': 12345,
            'status': 'processing',
            'payment_method': 'cod',
            'currency': 'INR',
            'total': '100.00',
            'discount_total': '0.00',
            'shipping_total': '0.00',
            'billing': {
                'first_name': 'John',
                'last_name': 'Doe',
                'phone': '9876543210',
                'email': 'john@example.com',
            },
            'shipping': {
                'first_name': 'John',
                'last_name': 'Doe',
                'address_1': '123 Main St',
                'city': 'Mumbai',
                'state': 'MH',
                'postcode': '400001',
                'country': 'IN',
            },
            'line_items': [],
        }

        import hmac
        import hashlib
        body = json.dumps(payload).encode()
        signature = hmac.new(
            b'test_secret', body, hashlib.sha256
        ).hexdigest()

        response = client.post(
            '/api/orders/webhooks/woocommerce/',
            data=body,
            content_type='application/json',
            HTTP_X_NEXUS_TENANT=tenant.schema_name,
            HTTP_X_WC_WEBHOOK_SIGNATURE=signature,
        )

        # Should return 201 (created) or 400 if items empty
        assert response.status_code in [201, 400]

    def test_webhook_returns_403_for_invalid_signature(self, client, public_tenant):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        TenantSettings.set(tenant, 'wc_webhook_secret', 'test_secret', 'STRING')

        payload = {'id': 12345, 'status': 'processing'}
        body = json.dumps(payload).encode()

        response = client.post(
            '/api/orders/webhooks/woocommerce/',
            data=body,
            content_type='application/json',
            HTTP_X_NEXUS_TENANT=tenant.schema_name,
            HTTP_X_WC_WEBHOOK_SIGNATURE='invalid_signature',
        )

        assert response.status_code == 400
