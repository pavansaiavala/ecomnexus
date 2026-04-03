from datetime import date

import pytest
from django.utils import timezone

from apps.nexus_core.managers import set_current_tenant
from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_marketplace.models import MarketplaceOrder, MarketplacePnL, PlatformFee

pytestmark = pytest.mark.django_db


class TestMarketplaceOrder:

    def test_create_order(self, public_tenant):
        tenant = TenantFactory()
        order = MarketplaceOrder.objects.create(
            tenant=tenant, platform='AMAZON_IN',
            external_order_id='AMZ-123-456',
            sku='SKU-001', qty=2,
            selling_price_paise=199900,
            commission_paise=29985,
            fulfilment_fee_paise=15000,
            net_payout_paise=154915,
            status='DELIVERED',
            order_date=timezone.now(),
        )
        assert order.platform == 'AMAZON_IN'
        assert order.net_payout_paise == 154915

    def test_unique_per_platform_order(self, public_tenant):
        tenant = TenantFactory()
        MarketplaceOrder.objects.create(
            tenant=tenant, platform='FLIPKART',
            external_order_id='FK-001', sku='SKU-001',
            order_date=timezone.now(),
        )
        with pytest.raises(Exception):
            MarketplaceOrder.objects.create(
                tenant=tenant, platform='FLIPKART',
                external_order_id='FK-001', sku='SKU-002',
                order_date=timezone.now(),
            )

    def test_all_platforms(self, public_tenant):
        expected = {
            'AMAZON_IN', 'AMAZON_AE', 'FLIPKART', 'BLINKIT', 'ZEPTO',
            'SWIGGY_INSTAMART', 'BB_NOW', 'NOON', 'TALABAT', 'CAREEM_NOW',
        }
        actual = {c[0] for c in MarketplaceOrder.PLATFORM_CHOICES}
        assert actual == expected

    def test_tenant_isolation(self, public_tenant):
        t1 = TenantFactory()
        t2 = TenantFactory()
        MarketplaceOrder.objects.create(
            tenant=t1, platform='BLINKIT', external_order_id='BL-1',
            sku='SKU-1', order_date=timezone.now(),
        )
        MarketplaceOrder.objects.create(
            tenant=t2, platform='ZEPTO', external_order_id='ZP-1',
            sku='SKU-1', order_date=timezone.now(),
        )
        set_current_tenant(t1)
        assert MarketplaceOrder.objects.count() == 1


class TestPlatformFee:

    def test_create_fee(self, public_tenant):
        tenant = TenantFactory()
        fee = PlatformFee.objects.create(
            tenant=tenant, platform='AMAZON_IN', sku='SKU-001',
            date=date(2026, 3, 15),
            storage_fee_paise=500, positioning_fee_paise=200,
            other_fees_paise=100,
        )
        assert fee.total_fees_paise == 800


class TestMarketplacePnL:

    def test_create_pnl(self, public_tenant):
        tenant = TenantFactory()
        pnl = MarketplacePnL.objects.create(
            tenant=tenant, platform='FLIPKART', sku='SKU-001',
            period='DAILY', period_date=date(2026, 3, 15),
            revenue_paise=500000, cogs_paise=200000,
            commission_paise=75000, fulfilment_fee_paise=25000,
            storage_fee_paise=5000,
            true_margin_paise=195000, true_margin_pct=39.00,
        )
        assert pnl.true_margin_pct == 39.00
        assert pnl.period == 'DAILY'
