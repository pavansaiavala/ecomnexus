"""
Order lifecycle tests — London School TDD (mock-first).
Tests status transitions, fraud scoring integration, and serializer output.
"""
import uuid
from unittest.mock import MagicMock, patch

import pytest


# ── Fixtures ───────────────────────────────────────────────────────────────────

@pytest.fixture
def mock_tenant():
    t = MagicMock()
    t.id = uuid.uuid4()
    t.schema_name = 'test_tenant'
    return t


@pytest.fixture
def mock_order(mock_tenant):
    order = MagicMock()
    order.id = uuid.uuid4()
    order.order_number = 'ORD-2026-001'
    order.tenant = mock_tenant
    order.grand_total_paise = 150000  # ₹1500
    order.is_interstate = True
    order.seller_state_code = '27'   # Maharashtra
    order.buyer_state_code = '07'    # Delhi
    order.is_cod = False
    order.ai_risk_score = 25
    order.payment_method = 'ONLINE'
    order.status = 'CONFIRMED'
    return order


# ── Status transition tests ────────────────────────────────────────────────────

class TestStatusEngine:
    def test_confirmed_can_transition_to_processing(self):
        from apps.nexus_orders.services.status_engine import StatusEngine
        from apps.nexus_orders.models import OrderStatus
        mock_order = MagicMock()
        mock_order.status = OrderStatus.CONFIRMED
        transitions = StatusEngine.available_transitions(mock_order)
        assert OrderStatus.PROCESSING in transitions

    def test_delivered_is_terminal(self):
        from apps.nexus_orders.services.status_engine import StatusEngine
        from apps.nexus_orders.models import OrderStatus
        mock_order = MagicMock()
        mock_order.status = OrderStatus.DELIVERED
        transitions = StatusEngine.available_transitions(mock_order)
        assert isinstance(transitions, (list, set, tuple))
        assert len(transitions) == 0

    def test_cancelled_is_terminal(self):
        from apps.nexus_orders.services.status_engine import StatusEngine
        from apps.nexus_orders.models import OrderStatus
        mock_order = MagicMock()
        mock_order.status = OrderStatus.CANCELLED
        transitions = StatusEngine.available_transitions(mock_order)
        assert isinstance(transitions, (list, set, tuple))
        assert len(transitions) == 0

    def test_can_transition_returns_bool(self):
        from apps.nexus_orders.services.status_engine import StatusEngine
        from apps.nexus_orders.models import OrderStatus
        mock_order = MagicMock()
        mock_order.status = OrderStatus.CONFIRMED
        result = StatusEngine.can_transition(mock_order, OrderStatus.PROCESSING)
        assert isinstance(result, bool)
        assert result is True

    def test_can_transition_invalid_returns_false(self):
        from apps.nexus_orders.services.status_engine import StatusEngine
        from apps.nexus_orders.models import OrderStatus
        mock_order = MagicMock()
        mock_order.status = OrderStatus.DELIVERED
        result = StatusEngine.can_transition(mock_order, OrderStatus.CONFIRMED)
        assert result is False

    def test_packed_can_transition_to_shipped(self):
        from apps.nexus_orders.services.status_engine import StatusEngine
        from apps.nexus_orders.models import OrderStatus
        mock_order = MagicMock()
        mock_order.status = OrderStatus.PACKED
        transitions = StatusEngine.available_transitions(mock_order)
        assert OrderStatus.SHIPPED in transitions

    def test_pending_payment_can_transition_to_confirmed(self):
        from apps.nexus_orders.services.status_engine import StatusEngine
        from apps.nexus_orders.models import OrderStatus
        mock_order = MagicMock()
        mock_order.status = OrderStatus.PENDING_PAYMENT
        transitions = StatusEngine.available_transitions(mock_order)
        assert OrderStatus.CONFIRMED in transitions


# ── Serializer field tests ─────────────────────────────────────────────────────

class TestOrderListSerializer:
    def test_grand_total_field_present(self):
        from apps.nexus_orders.serializers import OrderListSerializer
        field_names = list(OrderListSerializer().fields.keys())
        assert 'grand_total' in field_names

    def test_customer_field_present(self):
        from apps.nexus_orders.serializers import OrderListSerializer
        field_names = list(OrderListSerializer().fields.keys())
        assert 'customer' in field_names

    def test_required_fields_present(self):
        from apps.nexus_orders.serializers import OrderListSerializer
        field_names = list(OrderListSerializer().fields.keys())
        for f in ('order_number', 'status', 'grand_total_paise', 'ai_risk_score'):
            assert f in field_names

    def test_grand_total_method_returns_paise(self, mock_order):
        from apps.nexus_orders.serializers import OrderListSerializer
        # get_grand_total returns grand_total_paise (not divided)
        s = OrderListSerializer()
        mock_order.grand_total_paise = 250000
        result = s.get_grand_total(mock_order)
        assert result == 250000

    def test_get_customer_returns_none_when_no_customer_id(self, mock_order):
        from apps.nexus_orders.serializers import OrderListSerializer
        s = OrderListSerializer()
        mock_order.customer_id = None
        result = s.get_customer(mock_order)
        assert result is None


# ── Fraud scoring tests ────────────────────────────────────────────────────────

class TestFraudScoring:
    def test_disposable_email_domains_not_empty(self):
        from apps.nexus_bridges.views.tracking import _DISPOSABLE_EMAIL_DOMAINS
        assert len(_DISPOSABLE_EMAIL_DOMAINS) > 0

    def test_mailinator_in_disposable_domains(self):
        from apps.nexus_bridges.views.tracking import _DISPOSABLE_EMAIL_DOMAINS
        assert 'mailinator.com' in _DISPOSABLE_EMAIL_DOMAINS

    def test_guerrillamail_in_disposable_domains(self):
        from apps.nexus_bridges.views.tracking import _DISPOSABLE_EMAIL_DOMAINS
        assert 'guerrillamail.com' in _DISPOSABLE_EMAIL_DOMAINS

    def test_yopmail_in_disposable_domains(self):
        from apps.nexus_bridges.views.tracking import _DISPOSABLE_EMAIL_DOMAINS
        assert 'yopmail.com' in _DISPOSABLE_EMAIL_DOMAINS

    def test_gmail_not_in_disposable_domains(self):
        from apps.nexus_bridges.views.tracking import _DISPOSABLE_EMAIL_DOMAINS
        assert 'gmail.com' not in _DISPOSABLE_EMAIL_DOMAINS

    def test_yahoo_not_in_disposable_domains(self):
        from apps.nexus_bridges.views.tracking import _DISPOSABLE_EMAIL_DOMAINS
        assert 'yahoo.com' not in _DISPOSABLE_EMAIL_DOMAINS

    def test_outlook_not_in_disposable_domains(self):
        from apps.nexus_bridges.views.tracking import _DISPOSABLE_EMAIL_DOMAINS
        assert 'outlook.com' not in _DISPOSABLE_EMAIL_DOMAINS

    def test_fraud_view_class_exists(self):
        from apps.nexus_bridges.views.tracking import BridgeFraudScoreView
        assert BridgeFraudScoreView is not None

    def test_disposable_domains_is_frozenset(self):
        from apps.nexus_bridges.views.tracking import _DISPOSABLE_EMAIL_DOMAINS
        assert isinstance(_DISPOSABLE_EMAIL_DOMAINS, frozenset)


# ── TCS record tests ───────────────────────────────────────────────────────────

class TestTCSRecord:
    def test_tcs_model_required_fields_present(self):
        from apps.nexus_finance.models import TCSRecord
        field_names = [f.name for f in TCSRecord._meta.get_fields()]
        for expected in ('marketplace', 'tcs_amount_paise', 'status', 'period_year',
                         'period_month', 'tcs_rate_bps'):
            assert expected in field_names

    def test_tcs_status_choices(self):
        from apps.nexus_finance.models import TCSRecord
        statuses = [c[0] for c in TCSRecord.STATUS_CHOICES]
        assert 'PENDING' in statuses
        assert 'FILED' in statuses
        assert 'CLAIMED' in statuses

    def test_tcs_marketplace_choices(self):
        from apps.nexus_finance.models import TCSRecord
        marketplaces = [c[0] for c in TCSRecord.MARKETPLACE_CHOICES]
        assert 'AMAZON' in marketplaces
        assert 'FLIPKART' in marketplaces
        assert 'MEESHO' in marketplaces


# ── Wave planner tests ─────────────────────────────────────────────────────────

class TestWavePlanner:
    def test_wave_model_fields_and_statuses(self):
        from apps.nexus_wms.models import Wave
        field_names = [f.name for f in Wave._meta.get_fields()]
        assert 'status' in field_names
        assert 'order_count' in field_names
        statuses = [c[0] for c in Wave.STATUS_CHOICES]
        assert 'OPEN' in statuses
        assert 'PICKING' in statuses
        assert 'DISPATCHED' in statuses

    def test_picktask_wave_field_is_fk(self):
        from apps.nexus_wms.models import PickTask
        from django.db.models import ForeignKey
        wave_field = PickTask._meta.get_field('wave')
        assert isinstance(wave_field, ForeignKey)

    @patch('apps.nexus_wms.services.wave_planner.Wave')
    @patch('apps.nexus_wms.services.wave_planner.PickTask')
    def test_create_waves_creates_wave_record(self, mock_pick_task, mock_wave):
        from apps.nexus_wms.services.wave_planner import WavePlanner
        mock_tenant = MagicMock()
        mock_wave_instance = MagicMock(id=uuid.uuid4())
        mock_wave.objects.create.return_value = mock_wave_instance
        mock_pick_task.objects.filter.return_value.update.return_value = 3

        orders = [MagicMock(id=uuid.uuid4(), priority='HIGH') for _ in range(3)]
        result = WavePlanner._create_waves_for_group(mock_tenant, 'DEFAULT', orders)

        assert result == 3
        mock_wave.objects.create.assert_called_once()

    @patch('apps.nexus_wms.services.wave_planner.Wave')
    @patch('apps.nexus_wms.services.wave_planner.PickTask')
    def test_create_waves_assigns_batch_task_type(self, mock_pick_task, mock_wave):
        from apps.nexus_wms.services.wave_planner import WavePlanner
        mock_tenant = MagicMock()
        mock_wave.objects.create.return_value = MagicMock(id=uuid.uuid4())
        mock_pick_task.objects.filter.return_value.update.return_value = 2

        orders = [MagicMock(id=uuid.uuid4(), priority='NORMAL') for _ in range(2)]
        WavePlanner._create_waves_for_group(mock_tenant, 'DEFAULT', orders)

        call_kwargs = mock_pick_task.objects.filter.return_value.update.call_args[1]
        assert call_kwargs.get('task_type') == 'BATCH'

    @patch('apps.nexus_wms.services.wave_planner.Wave')
    @patch('apps.nexus_wms.services.wave_planner.PickTask')
    def test_create_waves_empty_orders_returns_zero(self, mock_pick_task, mock_wave):
        from apps.nexus_wms.services.wave_planner import WavePlanner
        mock_tenant = MagicMock()
        result = WavePlanner._create_waves_for_group(mock_tenant, 'DEFAULT', [])
        assert result == 0
        mock_wave.objects.create.assert_not_called()


# ── Carrier scoring tests ──────────────────────────────────────────────────────

class TestCarrierScoring:
    def test_score_carrier_function_is_callable(self):
        from apps.nexus_logistics.services.carrier_router import score_carrier
        assert callable(score_carrier)

    def test_score_carrier_returns_float_with_no_history(self):
        from apps.nexus_logistics.services.carrier_router import score_carrier
        mock_carrier = MagicMock()
        mock_carrier.base_rate_paise = 5000
        mock_carrier.weight_rate_per_500g_paise = 500
        mock_carrier.cod_charge_paise = 0
        order_data = {'weight_g': 500, 'pincode': '400001'}
        # score_carrier internally queries Shipment; patch to return empty
        with patch('apps.nexus_logistics.services.carrier_router.Shipment') as mock_shipment:
            mock_qs = MagicMock()
            mock_qs.count.return_value = 0
            mock_shipment.objects.filter.return_value = mock_qs
            result = score_carrier(mock_carrier, order_data, 10000)
        assert isinstance(result, float)
        assert 0.0 <= result <= 1.0

    def test_score_carrier_score_within_bounds(self):
        from apps.nexus_logistics.services.carrier_router import score_carrier
        mock_carrier = MagicMock()
        mock_carrier.base_rate_paise = 3000
        mock_carrier.weight_rate_per_500g_paise = 300
        mock_carrier.cod_charge_paise = 0
        order_data = {'weight_g': 1000, 'payment_method': 'ONLINE'}
        with patch('apps.nexus_logistics.services.carrier_router.Shipment') as mock_shipment:
            mock_qs = MagicMock()
            mock_qs.count.return_value = 0
            mock_shipment.objects.filter.return_value = mock_qs
            result = score_carrier(mock_carrier, order_data, 15000)
        assert 0.0 <= result <= 1.0
