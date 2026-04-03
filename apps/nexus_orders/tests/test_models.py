import pytest
from django.db import IntegrityError

from apps.nexus_orders.models import (
    OrderLineItem,
    OrderStatus,
    OrderStatusHistory,
)
from apps.nexus_orders.tests.factories import (
    OrderFactory,
    OrderLineItemFactory,
    OrderStatusHistoryFactory,
)


@pytest.mark.django_db
class TestOrder:
    def test_order_number_generated(self):
        order = OrderFactory()
        assert order.order_number.startswith('NXS-')
        assert len(order.order_number.split('-')) == 3

    def test_order_number_unique_per_order(self):
        # Orders for the same tenant should have unique order numbers
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        order1 = OrderFactory(tenant=tenant)
        order2 = OrderFactory(tenant=tenant)
        assert order1.order_number != order2.order_number
        # Both orders should have sequential numbers
        assert order1.order_number == 'NXS-2026-000001'
        assert order2.order_number == 'NXS-2026-000002'

    def test_calculate_interstate(self):
        order = OrderFactory(
            seller_state_code='MH',
            buyer_state_code='DL',
        )
        assert order.is_interstate is True

        order2 = OrderFactory(
            seller_state_code='MH',
            buyer_state_code='MH',
        )
        assert order2.is_interstate is False

    def test_calculate_totals(self):
        order = OrderFactory(subtotal_paise=0, grand_total_paise=0)
        OrderLineItemFactory(order=order, quantity=2, unit_price_paise=5000)
        order.calculate_totals()
        assert order.subtotal_paise == 10000
        assert order.grand_total_paise == 10000

    def test_is_cancellable(self):
        order_pending = OrderFactory(status=OrderStatus.PENDING_PAYMENT)
        assert order_pending.is_cancellable is True

        order_confirmed = OrderFactory(status=OrderStatus.CONFIRMED)
        assert order_confirmed.is_cancellable is True

        order_processing = OrderFactory(status=OrderStatus.PROCESSING)
        assert order_processing.is_cancellable is True

        order_packed = OrderFactory(status=OrderStatus.PACKED)
        assert order_packed.is_cancellable is False

        order_delivered = OrderFactory(status=OrderStatus.DELIVERED)
        assert order_delivered.is_cancellable is False

    def test_grand_total_rupees(self):
        order = OrderFactory(grand_total_paise=12550)
        assert order.grand_total_rupees == 125.50

    def test_item_count(self):
        order = OrderFactory()
        OrderLineItemFactory(order=order)
        OrderLineItemFactory(order=order)
        assert order.item_count == 2

    def test_total_quantity(self):
        order = OrderFactory()
        OrderLineItemFactory(order=order, quantity=2)
        OrderLineItemFactory(order=order, quantity=3)
        assert order.total_quantity == 5


@pytest.mark.django_db
class TestOrderLineItem:
    def test_save_auto_sets_sku_from_variant(self):
        item = OrderLineItemFactory()
        assert item.sku == item.variant.sku

    def test_save_auto_sets_product_name(self):
        item = OrderLineItemFactory()
        assert item.product_name == item.product.name

    def test_line_total_calculation(self):
        item = OrderLineItemFactory(quantity=2, unit_price_paise=5000, line_discount_paise=1000)
        assert item.line_total_paise == 9000  # (5000 * 2) - 1000

    def test_effective_quantity(self):
        item = OrderLineItemFactory(quantity=5, cancelled_quantity=2)
        assert item.effective_quantity == 3


@pytest.mark.django_db
class TestOrderStatusHistory:
    def test_immutable_update_raises(self):
        history = OrderStatusHistoryFactory()
        history.notes = "Updated notes"
        with pytest.raises(IntegrityError):
            history.save()

    def test_immutable_delete_raises(self):
        history = OrderStatusHistoryFactory()
        with pytest.raises(IntegrityError):
            history.delete()


@pytest.mark.django_db
class TestOrderTenantIsolation:
    def test_tenant_scoping(self, public_tenant):
        from apps.nexus_core.tests.factories import TenantFactory
        from apps.nexus_orders.models import Order

        tenant_a = TenantFactory()
        tenant_b = TenantFactory()
        order_a = OrderFactory(tenant=tenant_a)
        order_b = OrderFactory(tenant=tenant_b)

        # Orders are scoped to tenant
        orders_a = list(Order.objects.filter(tenant=tenant_a))
        assert order_a in orders_a
        assert order_b not in orders_a
