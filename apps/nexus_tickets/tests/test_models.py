import pytest

from apps.nexus_core.managers import set_current_tenant
from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_tickets.models import AIOverride, Ticket, TicketContext

pytestmark = pytest.mark.django_db


class TestTicket:

    def test_create_ticket(self, public_tenant):
        tenant = TenantFactory()
        ticket = Ticket.objects.create(
            tenant=tenant,
            type='NDR',
            priority='HIGH',
            status='PENDING_REVIEW',
            reference_id='ORD-12345',
        )
        assert ticket.type == 'NDR'
        assert ticket.priority == 'HIGH'
        assert ticket.ai_confidence == 0

    def test_low_confidence_property(self, public_tenant):
        tenant = TenantFactory()
        ticket = Ticket.objects.create(
            tenant=tenant, type='FRAUD', ai_confidence=45,
        )
        assert ticket.is_low_confidence is True

        ticket.ai_confidence = 85
        assert ticket.is_low_confidence is False

    def test_ticket_types_complete(self, public_tenant):
        """All 8 ticket types from the spec must exist."""
        expected = {'NDR', 'RETURN', 'FRAUD', 'INVENTORY', 'RECONCILIATION', 'SLA', 'COMPLAINT', 'QUALITY'}
        actual = {c[0] for c in Ticket.TYPE_CHOICES}
        assert actual == expected

    def test_ticket_statuses_complete(self, public_tenant):
        """All 6 statuses from the spec must exist."""
        expected = {'AI_PROCESSED', 'PENDING_REVIEW', 'CONFIRMED', 'OVERRIDDEN', 'ESCALATED', 'RESOLVED'}
        actual = {c[0] for c in Ticket.STATUS_CHOICES}
        assert actual == expected

    def test_tenant_isolation(self, public_tenant):
        t1 = TenantFactory()
        t2 = TenantFactory()
        Ticket.objects.create(tenant=t1, type='NDR')
        Ticket.objects.create(tenant=t2, type='FRAUD')

        set_current_tenant(t1)
        assert Ticket.objects.count() == 1
        assert Ticket.objects.first().type == 'NDR'


class TestTicketContext:

    def test_create_context(self, public_tenant):
        tenant = TenantFactory()
        ticket = Ticket.objects.create(tenant=tenant, type='RETURN')
        context = TicketContext.objects.create(
            tenant=tenant,
            ticket=ticket,
            context_json={
                'order_id': 'ORD-123',
                'product_name': 'Blue T-Shirt',
                'return_reason': 'Wrong size',
            },
        )
        assert context.context_json['return_reason'] == 'Wrong size'
        assert ticket.context == context


class TestAIOverride:

    def test_create_override(self, public_tenant):
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant)
        ticket = Ticket.objects.create(
            tenant=tenant, type='NDR',
            ai_verdict='RTO', ai_confidence=72,
        )
        override = AIOverride.objects.create(
            tenant=tenant,
            ticket=ticket,
            original_verdict='RTO',
            operator_choice='RETRY',
            reason='Customer confirmed availability on call',
            created_by=user,
        )
        assert override.original_verdict == 'RTO'
        assert override.operator_choice == 'RETRY'
        assert ticket.overrides.count() == 1
