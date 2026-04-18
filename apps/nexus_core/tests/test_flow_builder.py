from django.test import TestCase

from apps.nexus_core.models import FlowAssignment, FlowDefinition, FlowStatus, FlowTransition, Tenant
from apps.nexus_core.services.flow_resolver import FlowResolver


class FlowResolverTest(TestCase):
    def setUp(self):
        self.tenant = Tenant.objects.create(name='Test', schema_name='test')

        # Create a custom print flow
        self.print_flow = FlowDefinition.objects.create(
            tenant=self.tenant,
            name='Custom Print Flow',
            is_active=True,
        )

        # Create statuses
        self.s_draft = FlowStatus.objects.create(
            tenant=self.tenant, flow=self.print_flow,
            code='DESIGN_APPROVAL', label='Design Approval',
            status_type='INITIAL',
        )
        self.s_prod = FlowStatus.objects.create(
            tenant=self.tenant, flow=self.print_flow,
            code='PRODUCTION', label='In Production',
            status_type='ACTIVE',
        )
        self.s_done = FlowStatus.objects.create(
            tenant=self.tenant, flow=self.print_flow,
            code='COMPLETED', label='Delivered',
            status_type='TERMINAL_SUCCESS',
        )

        # Create transitions
        FlowTransition.objects.create(
            tenant=self.tenant, flow=self.print_flow,
            from_status=self.s_draft, to_status=self.s_prod,
            label='Approve Design', role_required='OPS_MANAGER',
        )
        FlowTransition.objects.create(
            tenant=self.tenant, flow=self.print_flow,
            from_status=self.s_prod, to_status=self.s_done,
            label='Mark Complete',
        )

        # Assign to a category
        self.category_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
        FlowAssignment.objects.create(
            tenant=self.tenant, flow=self.print_flow,
            scope='CATEGORY', category_id=self.category_id, priority=50,
        )

    def test_resolves_by_category(self):
        class MockOrder:
            primary_category_id = self.category_id
            channel = 'WEBSITE'

        flow = FlowResolver.resolve_for_order(MockOrder(), self.tenant)
        self.assertEqual(flow, self.print_flow)

    def test_falls_back_to_default(self):
        class MockOrder:
            primary_category_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
            channel = 'WEBSITE'

        flow = FlowResolver.resolve_for_order(MockOrder(), self.tenant)
        self.assertIsNone(flow)  # No DEFAULT assignment; falls to system

    def test_transition_list(self):
        class MockOrder:
            flow_status_code = 'DESIGN_APPROVAL'
            primary_category_id = self.category_id

        class MockUser:
            role = 'OPS_MANAGER'

        transitions = FlowResolver.get_valid_transitions(
            MockOrder(), self.tenant, MockUser()
        )
        self.assertEqual(len(transitions), 1)
        self.assertEqual(transitions[0]['to_status'], 'PRODUCTION')

    def test_role_filtering(self):
        class MockOrder:
            flow_status_code = 'DESIGN_APPROVAL'
            primary_category_id = self.category_id

        class MockUser:
            role = 'WAREHOUSE_OPERATOR'  # Below OPS_MANAGER

        transitions = FlowResolver.get_valid_transitions(
            MockOrder(), self.tenant, MockUser()
        )
        self.assertEqual(len(transitions), 0)  # Should be filtered out
