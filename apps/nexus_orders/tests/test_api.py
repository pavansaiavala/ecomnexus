import pytest
from django.urls import reverse
from rest_framework import status

from apps.nexus_orders.models import (
    CommChannel,
    FulfilmentType,
    Order,
    OrderChannel,
    OrderStatus,
    PaymentMethod,
)
from apps.nexus_orders.tests.factories import OrderFactory


@pytest.mark.django_db
class TestCheckoutAssess:
    def test_post_checkout_assess_returns_token_for_valid_cart(self, client, public_tenant):
        response = client.post(
            '/api/checkout/assess/',
            data={
                'customer_phone': '9876543210',
                'cart_items': [{'sku': 'TEST001', 'quantity': 1}],
                'pincode': '400001',
                'payment_method': 'COD',
                'order_value_paise': 50000,
            },
            content_type='application/json',
            HTTP_X_NEXUS_TENANT=public_tenant.schema_name,
        )
        assert response.status_code == status.HTTP_200_OK
        assert response.data['checkout_token'] is not None


@pytest.mark.django_db
class TestOrderAPI:
    def test_get_orders_with_view_ongoing_returns_only_self_ship_ongoing(self, public_tenant, auth_client):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        # Create self-ship ongoing order
        order1 = OrderFactory(tenant=tenant, status=OrderStatus.CONFIRMED, fulfilment_type=FulfilmentType.SELF_SHIP)
        # Create platform fulfilled order (should not appear)
        order2 = OrderFactory(tenant=tenant, status=OrderStatus.CONFIRMED, fulfilment_type=FulfilmentType.PLATFORM_FULFILLED)
        # Create delivered order (should not appear)
        order3 = OrderFactory(tenant=tenant, status=OrderStatus.DELIVERED, fulfilment_type=FulfilmentType.SELF_SHIP)

        response = auth_client.get('/api/orders/?view=ongoing')

        assert response.status_code == status.HTTP_200_OK
        order_ids = [o['id'] for o in response.data['results']]
        assert str(order1.id) in order_ids
        assert str(order2.id) not in order_ids
        assert str(order3.id) not in order_ids

    def test_get_orders_with_view_completed_returns_only_terminal_status(self, public_tenant, auth_client):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        order1 = OrderFactory(tenant=tenant, status=OrderStatus.DELIVERED)
        order2 = OrderFactory(tenant=tenant, status=OrderStatus.CANCELLED)
        order3 = OrderFactory(tenant=tenant, status=OrderStatus.CONFIRMED)

        response = auth_client.get('/api/orders/?view=completed')

        assert response.status_code == status.HTTP_200_OK
        order_ids = [o['id'] for o in response.data['results']]
        assert str(order1.id) in order_ids
        assert str(order2.id) in order_ids
        assert str(order3.id) not in order_ids

    def test_post_order_transition_transitions_correctly(self, public_tenant, auth_client, user_factory):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        user = user_factory(tenant=tenant)
        auth_client.force_authenticate(user=user)
        order = OrderFactory(tenant=tenant, status=OrderStatus.PENDING_PAYMENT)

        response = auth_client.post(
            f'/api/orders/{order.id}/transition/',
            data={'new_status': 'CONFIRMED', 'reason': 'Payment received'},
            content_type='application/json',
        )

        assert response.status_code == status.HTTP_200_OK
        assert response.data['status'] == 'transitioned'

        order.refresh_from_db()
        assert order.status == OrderStatus.CONFIRMED

    def test_post_order_transition_returns_400_for_invalid_transition(self, public_tenant, auth_client, user_factory):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        user = user_factory(tenant=tenant)
        auth_client.force_authenticate(user=user)
        order = OrderFactory(tenant=tenant, status=OrderStatus.DELIVERED)

        response = auth_client.post(
            f'/api/orders/{order.id}/transition/',
            data={'new_status': 'CONFIRMED'},
            content_type='application/json',
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_post_order_cancel_cancels_cancellable_order(self, public_tenant, auth_client, user_factory):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        user = user_factory(tenant=tenant)
        auth_client.force_authenticate(user=user)
        order = OrderFactory(tenant=tenant, status=OrderStatus.CONFIRMED)

        response = auth_client.post(
            f'/api/orders/{order.id}/cancel/',
            data={'reason': 'CUSTOMER_REQUEST'},
            content_type='application/json',
        )

        assert response.status_code == status.HTTP_200_OK
        order.refresh_from_db()
        assert order.status == OrderStatus.CANCELLED

    def test_post_order_cancel_returns_400_for_non_cancellable_order(self, public_tenant, auth_client, user_factory):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        user = user_factory(tenant=tenant)
        auth_client.force_authenticate(user=user)
        order = OrderFactory(tenant=tenant, status=OrderStatus.DELIVERED)

        response = auth_client.post(
            f'/api/orders/{order.id}/cancel/',
            data={'reason': 'CUSTOMER_REQUEST'},
            content_type='application/json',
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_get_orders_stats_returns_dashboard_stats(self, public_tenant, auth_client, user_factory):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        user = user_factory(tenant=tenant)
        auth_client.force_authenticate(user=user)
        OrderFactory(tenant=tenant, status=OrderStatus.CONFIRMED)

        response = auth_client.get('/api/orders/stats/')

        assert response.status_code == status.HTTP_200_OK
        assert 'today_order_count' in response.data
        assert 'ongoing_order_count' in response.data
        assert 'pending_dispatch_count' in response.data


@pytest.mark.django_db
class TestCrossTenantIsolation:
    def test_tenant_a_cannot_access_tenant_b_orders(self, public_tenant, auth_client, user_factory):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant_a = TenantFactory()
        tenant_b = TenantFactory()
        user_a = user_factory(tenant=tenant_a)
        order_b = OrderFactory(tenant=tenant_b)

        auth_client.force_authenticate(user=user_a)
        response = auth_client.get(f'/api/orders/{order_b.id}/')

        assert response.status_code == status.HTTP_404_NOT_FOUND
