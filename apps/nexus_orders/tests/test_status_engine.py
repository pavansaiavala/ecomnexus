from unittest.mock import patch

import pytest

from apps.nexus_orders.models import OrderStatus
from apps.nexus_orders.services.status_engine import (
    InvalidStatusTransition,
    StatusEngine,
)
from apps.nexus_orders.tests.factories import OrderFactory


@pytest.mark.django_db
class TestStatusEngine:
    def test_valid_transition_pending_to_confirmed(self):
        order = OrderFactory(status=OrderStatus.PENDING_PAYMENT)
        history = StatusEngine.transition(order, OrderStatus.CONFIRMED)
        assert order.status == OrderStatus.CONFIRMED
        assert history.to_status == OrderStatus.CONFIRMED
        assert order.confirmed_at is not None

    def test_valid_transition_confirmed_to_processing(self):
        order = OrderFactory(status=OrderStatus.CONFIRMED)
        history = StatusEngine.transition(order, OrderStatus.PROCESSING)
        assert order.status == OrderStatus.PROCESSING

    def test_invalid_transition_delivered_to_confirmed(self):
        order = OrderFactory(status=OrderStatus.DELIVERED)
        with pytest.raises(InvalidStatusTransition):
            StatusEngine.transition(order, OrderStatus.CONFIRMED)

    def test_invalid_transition_cancelled_to_confirmed(self):
        order = OrderFactory(status=OrderStatus.CANCELLED)
        with pytest.raises(InvalidStatusTransition):
            StatusEngine.transition(order, OrderStatus.CONFIRMED)

    def test_transition_creates_history_record(self):
        order = OrderFactory(status=OrderStatus.PENDING_PAYMENT)
        history = StatusEngine.transition(order, OrderStatus.CONFIRMED)
        assert history.order == order
        assert history.from_status == OrderStatus.PENDING_PAYMENT
        assert history.to_status == OrderStatus.CONFIRMED

    def test_transition_fires_signal(self):
        order = OrderFactory(status=OrderStatus.PENDING_PAYMENT)
        with patch('apps.nexus_orders.signals.order_status_changed.send') as mock_send:
            StatusEngine.transition(order, OrderStatus.CONFIRMED)
            mock_send.assert_called_once()

    def test_transition_sets_timestamp_confirmed(self):
        order = OrderFactory(status=OrderStatus.PENDING_PAYMENT)
        StatusEngine.transition(order, OrderStatus.CONFIRMED)
        assert order.confirmed_at is not None

    def test_transition_sets_timestamp_packed(self):
        order = OrderFactory(status=OrderStatus.PROCESSING)
        StatusEngine.transition(order, OrderStatus.PACKED)
        assert order.packed_at is not None

    def test_transition_sets_timestamp_shipped(self):
        order = OrderFactory(status=OrderStatus.READY_FOR_PICKUP)
        StatusEngine.transition(order, OrderStatus.SHIPPED)
        assert order.dispatched_at is not None

    def test_transition_sets_timestamp_delivered(self):
        order = OrderFactory(status=OrderStatus.OUT_FOR_DELIVERY)
        StatusEngine.transition(order, OrderStatus.DELIVERED)
        assert order.delivered_at is not None

    def test_can_transition_returns_true_for_valid(self):
        order = OrderFactory(status=OrderStatus.PENDING_PAYMENT)
        assert StatusEngine.can_transition(order, OrderStatus.CONFIRMED) is True

    def test_can_transition_returns_false_for_invalid(self):
        order = OrderFactory(status=OrderStatus.DELIVERED)
        assert StatusEngine.can_transition(order, OrderStatus.CONFIRMED) is False

    def test_available_transitions_returns_list(self):
        order = OrderFactory(status=OrderStatus.PENDING_PAYMENT)
        transitions = StatusEngine.available_transitions(order)
        assert OrderStatus.CONFIRMED in transitions
        assert OrderStatus.CANCELLED in transitions
