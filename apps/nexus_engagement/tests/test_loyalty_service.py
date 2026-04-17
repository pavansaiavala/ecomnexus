import pytest
from apps.nexus_engagement.models import CustomerLoyalty, LoyaltyProgram, LoyaltyTransaction
from apps.nexus_engagement.services.loyalty_service import LoyaltyService
from apps.nexus_customers.models import Customer


@pytest.fixture
def loyalty_program(public_tenant):
    return LoyaltyProgram.objects.create(
        tenant=public_tenant,
        name='Test Program',
        points_per_100_rupees=2,
        redemption_rate_paise_per_point=100,
        tiers_json=[
            {'name': 'Silver', 'min_points': 100, 'benefits': []},
            {'name': 'Gold',   'min_points': 500, 'benefits': []},
        ],
        is_active=True,
    )


@pytest.fixture
def customer(public_tenant):
    return Customer.objects.create(
        tenant=public_tenant,
        phone='9000000001',
        name='Test Customer',
    )


class TestLoyaltyServiceEarnPoints:

    def test_earn_points_creates_transaction(self, public_tenant, loyalty_program, customer):
        from unittest.mock import MagicMock
        order = MagicMock()
        order.id = __import__('uuid').uuid4()
        order.tenant = public_tenant
        order.customer = customer
        order.grand_total_paise = 50000  # ₹500

        points = LoyaltyService.earn_points(public_tenant, customer, order)

        assert points == 10  # 500 ÷ 100 × 2 = 10
        txn = LoyaltyTransaction.objects.filter(
            tenant=public_tenant, customer=customer, type='EARN', order_id=order.id
        ).first()
        assert txn is not None
        assert txn.points == 10

    def test_earn_points_is_idempotent(self, public_tenant, loyalty_program, customer):
        from unittest.mock import MagicMock
        order = MagicMock()
        order.id = __import__('uuid').uuid4()
        order.tenant = public_tenant
        order.customer = customer
        order.grand_total_paise = 50000

        LoyaltyService.earn_points(public_tenant, customer, order)
        points = LoyaltyService.earn_points(public_tenant, customer, order)

        assert points == 0  # Second call returns 0 (idempotent)
        assert LoyaltyTransaction.objects.filter(
            tenant=public_tenant, customer=customer, type='EARN', order_id=order.id
        ).count() == 1  # Only one transaction

    def test_earn_points_updates_customer_loyalty_balance(self, public_tenant, loyalty_program, customer):
        from unittest.mock import MagicMock
        order = MagicMock()
        order.id = __import__('uuid').uuid4()
        order.tenant = public_tenant
        order.customer = customer
        order.grand_total_paise = 100000  # ₹1000

        LoyaltyService.earn_points(public_tenant, customer, order)

        loyalty = CustomerLoyalty.objects.get(tenant=public_tenant, customer=customer)
        assert loyalty.points_balance == 20  # 1000 ÷ 100 × 2 = 20
        assert loyalty.lifetime_points == 20

    def test_earn_points_no_program_returns_zero(self, public_tenant, customer):
        from unittest.mock import MagicMock
        order = MagicMock()
        order.id = __import__('uuid').uuid4()
        order.grand_total_paise = 50000

        # No LoyaltyProgram exists for this tenant
        points = LoyaltyService.earn_points(public_tenant, customer, order)
        assert points == 0

    def test_tier_upgrade_on_lifetime_threshold(self, public_tenant, loyalty_program, customer):
        """Earning enough lifetime points should upgrade tier to Silver."""
        from unittest.mock import MagicMock

        for i in range(6):  # 6 × ₹1000 = 6000 → 120 lifetime points → Silver (min 100)
            order = MagicMock()
            order.id = __import__('uuid').uuid4()
            order.tenant = public_tenant
            order.customer = customer
            order.grand_total_paise = 100000
            LoyaltyService.earn_points(public_tenant, customer, order)

        loyalty = CustomerLoyalty.objects.get(tenant=public_tenant, customer=customer)
        assert loyalty.tier == 'Silver'
        assert loyalty.tier_achieved_at is not None


class TestLoyaltyServiceVoidPoints:

    def test_void_points_creates_expire_transaction(self, public_tenant, loyalty_program, customer):
        from unittest.mock import MagicMock
        order = MagicMock()
        order.id = __import__('uuid').uuid4()
        order.tenant = public_tenant
        order.customer = customer
        order.grand_total_paise = 50000

        LoyaltyService.earn_points(public_tenant, customer, order)
        voided = LoyaltyService.void_points(public_tenant, customer, order)

        assert voided == 10
        assert LoyaltyTransaction.objects.filter(
            tenant=public_tenant, customer=customer, type='EXPIRE'
        ).exists()

    def test_void_points_reduces_balance(self, public_tenant, loyalty_program, customer):
        from unittest.mock import MagicMock
        order = MagicMock()
        order.id = __import__('uuid').uuid4()
        order.tenant = public_tenant
        order.customer = customer
        order.grand_total_paise = 50000

        LoyaltyService.earn_points(public_tenant, customer, order)
        LoyaltyService.void_points(public_tenant, customer, order)

        loyalty = CustomerLoyalty.objects.get(tenant=public_tenant, customer=customer)
        assert loyalty.points_balance == 0

    def test_void_points_is_idempotent(self, public_tenant, loyalty_program, customer):
        from unittest.mock import MagicMock
        order = MagicMock()
        order.id = __import__('uuid').uuid4()
        order.tenant = public_tenant
        order.customer = customer
        order.grand_total_paise = 50000

        LoyaltyService.earn_points(public_tenant, customer, order)
        LoyaltyService.void_points(public_tenant, customer, order)
        voided = LoyaltyService.void_points(public_tenant, customer, order)

        assert voided == 0  # Second void returns 0
