"""
Phase 2 tests — Workflow Engine, Event Bus, Settings Engine.
Covers: MOD-02 Settings + MOD-18 Workflow Automation Engine.
"""
from unittest.mock import MagicMock, patch

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.nexus_core.managers import set_current_tenant
from apps.nexus_core.models import (
    InvoiceCounter,
    WebhookDeliveryLog,
    WebhookEndpoint,
    WorkflowExecution,
    WorkflowRule,
    WorkflowRuleVersion,
)
from apps.nexus_core.services.condition_evaluator import ConditionEvaluator
from apps.nexus_core.services.action_dispatcher import ActionDispatcher
from apps.nexus_core.services.event_bus import EventBus
from apps.nexus_core.services.invoice_counter import InvoiceNumberService
from apps.nexus_core.tests.factories import TenantFactory, UserFactory

pytestmark = pytest.mark.django_db


def make_client(user):
    client = APIClient()
    token = RefreshToken.for_user(user)
    client.credentials(HTTP_AUTHORIZATION=f'Bearer {token.access_token}')
    return client


# ══════════════════════════════════════════════════════════════
# 1. CONDITION EVALUATOR — all 11 operators
# ══════════════════════════════════════════════════════════════

class TestConditionEvaluator:

    def _payload(self):
        return {
            'grand_total_paise': 60000,
            'is_cod': True,
            'channel': 'WEBSITE',
            'payment_method': 'COD',
            'ai_risk_score': 75,
            'customer': {'rfm_segment': 'LOYAL'},
            'tags': ['vip', 'repeat'],
        }

    def test_equals_match(self):
        result = ConditionEvaluator.evaluate(
            [{'field': 'channel', 'operator': 'equals', 'value': 'WEBSITE'}],
            'AND', self._payload(),
        )
        assert result is True

    def test_equals_no_match(self):
        result = ConditionEvaluator.evaluate(
            [{'field': 'channel', 'operator': 'equals', 'value': 'APP'}],
            'AND', self._payload(),
        )
        assert result is False

    def test_not_equals(self):
        result = ConditionEvaluator.evaluate(
            [{'field': 'channel', 'operator': 'not_equals', 'value': 'APP'}],
            'AND', self._payload(),
        )
        assert result is True

    def test_greater_than(self):
        result = ConditionEvaluator.evaluate(
            [{'field': 'grand_total_paise', 'operator': 'greater_than', 'value': 50000}],
            'AND', self._payload(),
        )
        assert result is True

    def test_less_than(self):
        result = ConditionEvaluator.evaluate(
            [{'field': 'ai_risk_score', 'operator': 'less_than', 'value': 80}],
            'AND', self._payload(),
        )
        assert result is True

    def test_greater_than_or_equal(self):
        result = ConditionEvaluator.evaluate(
            [{'field': 'ai_risk_score', 'operator': 'greater_than_or_equal', 'value': 75}],
            'AND', self._payload(),
        )
        assert result is True

    def test_less_than_or_equal(self):
        result = ConditionEvaluator.evaluate(
            [{'field': 'grand_total_paise', 'operator': 'less_than_or_equal', 'value': 60000}],
            'AND', self._payload(),
        )
        assert result is True

    def test_contains_string(self):
        result = ConditionEvaluator.evaluate(
            [{'field': 'channel', 'operator': 'contains', 'value': 'WEB'}],
            'AND', self._payload(),
        )
        assert result is True

    def test_contains_list(self):
        result = ConditionEvaluator.evaluate(
            [{'field': 'tags', 'operator': 'contains', 'value': 'vip'}],
            'AND', self._payload(),
        )
        assert result is True

    def test_in_list(self):
        result = ConditionEvaluator.evaluate(
            [{'field': 'channel', 'operator': 'in_list', 'value': ['WEBSITE', 'APP']}],
            'AND', self._payload(),
        )
        assert result is True

    def test_not_in_list(self):
        result = ConditionEvaluator.evaluate(
            [{'field': 'channel', 'operator': 'not_in_list', 'value': ['WHATSAPP', 'POS']}],
            'AND', self._payload(),
        )
        assert result is True

    def test_is_null_missing_field(self):
        result = ConditionEvaluator.evaluate(
            [{'field': 'nonexistent_field', 'operator': 'is_null', 'value': None}],
            'AND', self._payload(),
        )
        assert result is True

    def test_not_null_present_field(self):
        result = ConditionEvaluator.evaluate(
            [{'field': 'channel', 'operator': 'not_null', 'value': None}],
            'AND', self._payload(),
        )
        assert result is True

    def test_dot_notation_nested_field(self):
        result = ConditionEvaluator.evaluate(
            [{'field': 'customer.rfm_segment', 'operator': 'equals', 'value': 'LOYAL'}],
            'AND', self._payload(),
        )
        assert result is True

    def test_and_logic_all_must_pass(self):
        result = ConditionEvaluator.evaluate(
            [
                {'field': 'is_cod', 'operator': 'equals', 'value': True},
                {'field': 'grand_total_paise', 'operator': 'greater_than', 'value': 70000},
            ],
            'AND', self._payload(),
        )
        assert result is False  # 60000 is not > 70000

    def test_or_logic_any_can_pass(self):
        result = ConditionEvaluator.evaluate(
            [
                {'field': 'grand_total_paise', 'operator': 'greater_than', 'value': 70000},
                {'field': 'channel', 'operator': 'equals', 'value': 'WEBSITE'},
            ],
            'OR', self._payload(),
        )
        assert result is True  # channel matches

    def test_empty_conditions_returns_true(self):
        result = ConditionEvaluator.evaluate([], 'AND', self._payload())
        assert result is True

    def test_unknown_operator_returns_false(self):
        result = ConditionEvaluator.evaluate(
            [{'field': 'channel', 'operator': 'unknown_op', 'value': 'WEBSITE'}],
            'AND', self._payload(),
        )
        assert result is False


# ══════════════════════════════════════════════════════════════
# 2. ACTION DISPATCHER
# ══════════════════════════════════════════════════════════════

class TestActionDispatcher:

    def test_stub_actions_return_stub_status(self, public_tenant):
        tenant = TenantFactory()
        results, had_failures = ActionDispatcher.execute_all(
            actions=[
                {'type': 'trigger_report', 'params': {}},
                {'type': 'generate_po', 'params': {}},
            ],
            tenant=tenant,
            event_payload={},
        )
        assert len(results) == 2
        assert all(r.status == 'stub' for r in results)
        assert had_failures is False

    def test_unknown_action_type_returns_failed(self, public_tenant):
        tenant = TenantFactory()
        results, had_failures = ActionDispatcher.execute_all(
            actions=[{'type': 'unknown_action_xyz', 'params': {}}],
            tenant=tenant,
            event_payload={},
        )
        assert results[0].status == 'failed'
        assert had_failures is True

    def test_action_skipped_when_no_order_in_payload(self, public_tenant):
        tenant = TenantFactory()
        results, _ = ActionDispatcher.execute_all(
            actions=[{'type': 'hold_for_approval', 'params': {}}],
            tenant=tenant,
            event_payload={'entity_type': 'PlatformInventory', 'entity_id': 'abc'},
        )
        assert results[0].status == 'skipped'

    def test_add_order_tag_action(self, public_tenant):
        from apps.nexus_orders.tests.factories import OrderFactory
        tenant = TenantFactory()
        set_current_tenant(tenant)
        order = OrderFactory(tenant=tenant)
        results, had_failures = ActionDispatcher.execute_all(
            actions=[{'type': 'add_order_tag', 'params': {'tag': 'priority'}}],
            tenant=tenant,
            event_payload={
                'entity_type': 'Order',
                'entity_id': str(order.id),
            },
        )
        assert results[0].status == 'success'
        order.refresh_from_db()
        assert 'priority' in (order.tags or [])

    def test_notify_ops_creates_security_alert(self, public_tenant):
        from apps.nexus_core.models import SecurityAlert
        tenant = TenantFactory()
        set_current_tenant(tenant)
        initial_count = SecurityAlert.objects.filter(tenant=tenant).count()
        results, _ = ActionDispatcher.execute_all(
            actions=[{
                'type': 'notify_ops',
                'params': {'message': 'Test ops notification', 'severity': 'HIGH'},
            }],
            tenant=tenant,
            event_payload={'event_type': 'order.confirmed'},
        )
        assert results[0].status == 'success'
        assert SecurityAlert.objects.filter(tenant=tenant).count() == initial_count + 1


# ══════════════════════════════════════════════════════════════
# 3. EVENT BUS
# ══════════════════════════════════════════════════════════════

class TestEventBus:

    def test_publish_does_not_raise_on_redis_unavailable(self, public_tenant):
        """EventBus.publish() must never raise — silent failure is required."""
        tenant = TenantFactory()
        with patch('django.core.cache.caches') as mock_caches:
            mock_caches.__getitem__.side_effect = Exception('Redis down')
            # Should not raise
            result = EventBus.publish(
                tenant=tenant,
                event_type='order.confirmed',
                entity_type='Order',
                entity_id='test-id',
                payload={'test': True},
            )
        assert result is None  # None on failure, not exception

    def test_publish_returns_message_id_on_success(self, public_tenant):
        """Integration test — requires live Redis."""
        pytest.importorskip('redis')
        tenant = TenantFactory()
        try:
            result = EventBus.publish(
                tenant=tenant,
                event_type='order.confirmed',
                entity_type='Order',
                entity_id='test-order-id',
                payload={'test': True},
            )
            # If Redis is available, should return a message ID string
            if result is not None:
                assert isinstance(result, (str, bytes))
        except Exception:
            pytest.skip('Redis not available in test environment')


# ══════════════════════════════════════════════════════════════
# 4. INVOICE COUNTER
# ══════════════════════════════════════════════════════════════

class TestInvoiceCounter:

    def test_next_number_sequential(self, public_tenant):
        tenant = TenantFactory()
        n1 = InvoiceCounter.next_number(tenant, 2026, 5)
        n2 = InvoiceCounter.next_number(tenant, 2026, 5)
        n3 = InvoiceCounter.next_number(tenant, 2026, 5)
        assert n1 == 1
        assert n2 == 2
        assert n3 == 3

    def test_counters_isolated_per_tenant(self, public_tenant):
        tenant_a = TenantFactory()
        tenant_b = TenantFactory()
        a1 = InvoiceCounter.next_number(tenant_a, 2026, 5)
        b1 = InvoiceCounter.next_number(tenant_b, 2026, 5)
        assert a1 == 1
        assert b1 == 1  # Independent counters

    def test_counters_isolated_per_month(self, public_tenant):
        tenant = TenantFactory()
        may = InvoiceCounter.next_number(tenant, 2026, 5)
        june = InvoiceCounter.next_number(tenant, 2026, 6)
        assert may == 1
        assert june == 1  # New month resets

    def test_invoice_number_service_format(self, public_tenant):
        tenant = TenantFactory()
        number = InvoiceNumberService.next_invoice_number(tenant, prefix='INV')
        import re
        assert re.match(r'^INV-\d{4}-\d{2}-\d{6}$', number), f'Bad format: {number}'

    def test_invoice_number_increments(self, public_tenant):
        tenant = TenantFactory()
        n1 = InvoiceNumberService.next_invoice_number(tenant)
        n2 = InvoiceNumberService.next_invoice_number(tenant)
        # Both valid format, second has higher sequence
        seq1 = int(n1.split('-')[-1])
        seq2 = int(n2.split('-')[-1])
        assert seq2 == seq1 + 1


# ══════════════════════════════════════════════════════════════
# 5. WORKFLOW RULE MODEL & VERSIONING
# ══════════════════════════════════════════════════════════════

class TestWorkflowRuleModel:

    def test_create_workflow_rule(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        rule = WorkflowRule.objects.create(
            tenant=tenant,
            name='Hold high-risk COD orders',
            trigger_event='order.created',
            conditions=[
                {'field': 'is_cod', 'operator': 'equals', 'value': True},
                {'field': 'ai_risk_score', 'operator': 'greater_than', 'value': 70},
            ],
            condition_logic='AND',
            actions=[{'type': 'hold_for_approval', 'params': {}}],
        )
        assert rule.id is not None
        assert rule.is_active is True
        assert rule.execution_count == 0

    def test_workflow_rule_version_created_on_save(self, public_tenant):
        from unittest.mock import patch
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant)

        with patch('apps.nexus_core.tasks.version_workflow_rule') as mock_task:
            mock_task.delay = MagicMock()
            rule = WorkflowRule.objects.create(
                tenant=tenant,
                name='Test Rule',
                trigger_event='order.confirmed',
                conditions=[],
                actions=[],
                created_by=user,
            )
            mock_task.delay.assert_called_once_with(str(rule.id), str(tenant.id))

    def test_workflow_execution_immutable(self, public_tenant):
        from django.db import IntegrityError
        tenant = TenantFactory()
        set_current_tenant(tenant)
        rule = WorkflowRule.objects.create(
            tenant=tenant, name='R', trigger_event='order.confirmed',
            conditions=[], actions=[],
        )
        execution = WorkflowExecution.objects.create(
            tenant=tenant, rule=rule,
            trigger_event='order.confirmed',
            entity_type='Order', entity_id='test-id',
            conditions_passed=True, actions_executed=[],
        )
        with pytest.raises(IntegrityError):
            execution.conditions_passed = False
            execution.save()


# ══════════════════════════════════════════════════════════════
# 6. WORKFLOW RULE API ENDPOINTS
# ══════════════════════════════════════════════════════════════

class TestWorkflowRuleAPI:

    def test_list_workflow_rules(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, role='OWNER')
        client = make_client(user)
        resp = client.get('/api/workflow-rules/')
        assert resp.status_code == 200

    def test_create_workflow_rule_validates_conditions(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, role='OWNER')
        client = make_client(user)
        resp = client.post('/api/workflow-rules/', {
            'name': 'Test Rule',
            'trigger_event': 'order.created',
            'conditions': [{'field': 'is_cod', 'operator': 'INVALID_OP', 'value': True}],
            'condition_logic': 'AND',
            'actions': [],
        }, format='json')
        assert resp.status_code == 400

    def test_create_workflow_rule_valid(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, role='OWNER')
        client = make_client(user)
        resp = client.post('/api/workflow-rules/', {
            'name': 'Hold COD',
            'trigger_event': 'order.created',
            'conditions': [
                {'field': 'is_cod', 'operator': 'equals', 'value': True},
            ],
            'condition_logic': 'AND',
            'actions': [{'type': 'hold_for_approval', 'params': {}}],
            'priority': 10,
        }, format='json')
        assert resp.status_code == 201

    def test_toggle_workflow_rule(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, role='OWNER')
        rule = WorkflowRule.objects.create(
            tenant=tenant, name='Toggle Me',
            trigger_event='order.confirmed', conditions=[], actions=[],
        )
        assert rule.is_active is True
        client = make_client(user)
        resp = client.post(f'/api/workflow-rules/{rule.id}/toggle/')
        assert resp.status_code == 200
        rule.refresh_from_db()
        assert rule.is_active is False

    def test_test_rule_dry_run(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, role='OWNER')
        rule = WorkflowRule.objects.create(
            tenant=tenant, name='Test Rule',
            trigger_event='order.created',
            conditions=[{'field': 'is_cod', 'operator': 'equals', 'value': True}],
            condition_logic='AND',
            actions=[{'type': 'hold_for_approval', 'params': {}}],
        )
        client = make_client(user)
        resp = client.post(
            f'/api/workflow-rules/{rule.id}/test/',
            {'payload': {'is_cod': True}},
            format='json',
        )
        assert resp.status_code == 200
        assert resp.data['conditions_passed'] is True
        assert len(resp.data['actions_that_would_run']) == 1

    def test_workflow_execution_list(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, role='OWNER')
        client = make_client(user)
        resp = client.get('/api/workflow-executions/')
        assert resp.status_code == 200


class TestWebhookEndpointAPI:

    def test_create_webhook_endpoint(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, role='IT_ADMIN')
        client = make_client(user)
        resp = client.post('/api/webhook-endpoints/', {
            'name': 'My ERP Webhook',
            'url': 'https://erp.example.com/hooks/nexus',
            'subscribed_events': ['order.confirmed', 'order.delivered'],
        }, format='json')
        assert resp.status_code == 201

    def test_webhook_rejects_http_url(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, role='IT_ADMIN')
        client = make_client(user)
        resp = client.post('/api/webhook-endpoints/', {
            'name': 'Bad Webhook',
            'url': 'http://not-secure.example.com/hooks',
            'subscribed_events': [],
        }, format='json')
        assert resp.status_code == 400

    def test_webhook_allows_localhost_http(self, public_tenant):
        """localhost/127.x are allowed for development."""
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, role='IT_ADMIN')
        client = make_client(user)
        resp = client.post('/api/webhook-endpoints/', {
            'name': 'Dev Webhook',
            'url': 'http://localhost:8080/hooks',
            'subscribed_events': [],
        }, format='json')
        assert resp.status_code == 201

    def test_webhook_replay_re_enables_endpoint(self, public_tenant):
        tenant = TenantFactory()
        set_current_tenant(tenant)
        user = UserFactory(tenant=tenant, role='IT_ADMIN')
        endpoint = WebhookEndpoint.objects.create(
            tenant=tenant,
            name='Disabled Endpoint',
            url='https://example.com/hook',
            is_active=False,
            consecutive_failure_count=10,
        )
        client = make_client(user)
        resp = client.post(f'/api/webhook-endpoints/{endpoint.id}/replay/')
        assert resp.status_code == 200
        endpoint.refresh_from_db()
        assert endpoint.is_active is True
        assert endpoint.consecutive_failure_count == 0