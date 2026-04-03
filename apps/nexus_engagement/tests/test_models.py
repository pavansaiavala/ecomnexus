import uuid

import pytest

from apps.nexus_core.managers import set_current_tenant
from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_customers.tests.factories import CustomerFactory
from apps.nexus_engagement.models import (
    AutomationFlow,
    Campaign,
    CustomerLoyalty,
    LoyaltyProgram,
    LoyaltyTransaction,
    ReferralCode,
)

pytestmark = pytest.mark.django_db


class TestLoyaltyProgram:

    def test_create_program(self, public_tenant):
        tenant = TenantFactory()
        program = LoyaltyProgram.objects.create(
            tenant=tenant, name='Nexus Rewards',
            points_per_100_rupees=2,
            redemption_rate_paise_per_point=50,
            tiers_json=[
                {'name': 'Silver', 'min_points': 0, 'benefits': ['Free shipping']},
                {'name': 'Gold', 'min_points': 500, 'benefits': ['Free shipping', '5% discount']},
                {'name': 'Platinum', 'min_points': 2000, 'benefits': ['Free shipping', '10% discount', 'Priority support']},
            ],
            is_active=True,
        )
        assert program.points_per_100_rupees == 2
        assert len(program.tiers_json) == 3


class TestCustomerLoyalty:

    def test_create_loyalty(self, public_tenant):
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        program = LoyaltyProgram.objects.create(
            tenant=tenant, name='Test Program',
            points_per_100_rupees=1,
        )
        loyalty = CustomerLoyalty.objects.create(
            tenant=tenant, customer=customer, program=program,
            points_balance=500, tier='Gold', lifetime_points=1200,
        )
        assert loyalty.points_balance == 500
        assert loyalty.tier == 'Gold'
        assert customer.loyalty == loyalty


class TestLoyaltyTransaction:

    def test_earn_points(self, public_tenant):
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        txn = LoyaltyTransaction.objects.create(
            tenant=tenant, customer=customer,
            points=100, type='EARN',
            order_id=uuid.uuid4(), reference='Order purchase',
        )
        assert str(txn) == '+100 pts (EARN)'

    def test_redeem_points(self, public_tenant):
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        txn = LoyaltyTransaction.objects.create(
            tenant=tenant, customer=customer,
            points=50, type='REDEEM',
            reference='Checkout redemption',
        )
        assert str(txn) == '-50 pts (REDEEM)'

    def test_all_transaction_types(self, public_tenant):
        expected = {'EARN', 'REDEEM', 'EXPIRE', 'BONUS'}
        actual = {c[0] for c in LoyaltyTransaction.TYPE_CHOICES}
        assert actual == expected


class TestCampaign:

    def test_create_campaign(self, public_tenant):
        tenant = TenantFactory()
        campaign = Campaign.objects.create(
            tenant=tenant, name='Summer Sale',
            channel='WHATSAPP',
            message_template='Hi {{name}}, check out our summer sale!',
            status='DRAFT',
        )
        assert campaign.status == 'DRAFT'
        assert campaign.open_rate == 0

    def test_campaign_metrics(self, public_tenant):
        tenant = TenantFactory()
        campaign = Campaign.objects.create(
            tenant=tenant, name='Metrics Test',
            channel='EMAIL', message_template='Test',
            sent_count=1000, open_count=250,
            click_count=50, conversion_count=10,
        )
        assert campaign.open_rate == 25.0
        assert campaign.click_rate == 5.0
        assert campaign.conversion_rate == 1.0

    def test_all_statuses(self, public_tenant):
        expected = {'DRAFT', 'SCHEDULED', 'SENDING', 'SENT', 'PAUSED', 'CANCELLED'}
        actual = {c[0] for c in Campaign.STATUS_CHOICES}
        assert actual == expected


class TestAutomationFlow:

    def test_create_flow(self, public_tenant):
        tenant = TenantFactory()
        flow = AutomationFlow.objects.create(
            tenant=tenant, name='Cart Recovery',
            trigger_event='CART_ABANDONED',
            steps_json=[
                {'delay_hours': 1, 'action': 'send_notification', 'channel': 'WHATSAPP'},
                {'delay_hours': 24, 'action': 'send_notification', 'channel': 'EMAIL'},
                {'delay_hours': 72, 'action': 'send_notification', 'channel': 'SMS'},
            ],
            is_active=True,
        )
        assert len(flow.steps_json) == 3
        assert flow.is_active is True

    def test_all_triggers(self, public_tenant):
        expected = {
            'CART_ABANDONED', 'ORDER_DELIVERED', 'INACTIVE_30D',
            'INACTIVE_60D', 'BIRTHDAY', 'FIRST_PURCHASE',
            'REPEAT_PURCHASE', 'REVIEW_REQUEST', 'WIN_BACK',
            'LOYALTY_TIER_UP',
        }
        actual = {c[0] for c in AutomationFlow.TRIGGER_CHOICES}
        assert actual == expected

    def test_unique_trigger_per_tenant(self, public_tenant):
        tenant = TenantFactory()
        AutomationFlow.objects.create(
            tenant=tenant, name='Flow 1',
            trigger_event='CART_ABANDONED', steps_json=[],
        )
        with pytest.raises(Exception):
            AutomationFlow.objects.create(
                tenant=tenant, name='Flow 2',
                trigger_event='CART_ABANDONED', steps_json=[],
            )


class TestReferralCode:

    def test_create_referral(self, public_tenant):
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        ref = ReferralCode.objects.create(
            tenant=tenant, customer=customer,
            code='SAKETH2026',
            uses_count=5, total_reward_paise_given=25000,
        )
        assert ref.code == 'SAKETH2026'
        assert ref.uses_count == 5
        assert customer.referral_code == ref

    def test_unique_code_per_tenant(self, public_tenant):
        tenant = TenantFactory()
        c1 = CustomerFactory(tenant=tenant)
        c2 = CustomerFactory(tenant=tenant)
        ReferralCode.objects.create(tenant=tenant, customer=c1, code='UNIQUE1')
        with pytest.raises(Exception):
            ReferralCode.objects.create(tenant=tenant, customer=c2, code='UNIQUE1')


class TestTenantIsolation:

    def test_campaign_isolation(self, public_tenant):
        t1 = TenantFactory()
        t2 = TenantFactory()
        Campaign.objects.create(
            tenant=t1, name='T1 Campaign',
            channel='SMS', message_template='hi',
        )
        Campaign.objects.create(
            tenant=t2, name='T2 Campaign',
            channel='SMS', message_template='hi',
        )
        set_current_tenant(t1)
        assert Campaign.objects.count() == 1
        assert Campaign.objects.first().name == 'T1 Campaign'
