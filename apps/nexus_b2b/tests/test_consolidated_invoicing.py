"""
PROMPT-10 — B2B-060: Consolidated Invoicing tests.

Tests:
  1. 12 orders → 1 consolidated invoice with 12 line rows
  2. Sum of rows = sum of individual order totals
  3. CGST/SGST/IGST preserved (not recomputed)
  4. outstanding_balance updates correctly
  5. consolidation_enabled=False → no invoice generated
  6. Running job twice same month → idempotent (no duplicate)
"""
import uuid
from datetime import timedelta
from unittest.mock import patch

import pytest
from django.utils import timezone

from apps.nexus_b2b.models import B2BAccount, ConsolidatedInvoice
from apps.nexus_b2b.tests.factories import B2BAccountFactory
from apps.nexus_customers.tests.factories import CustomerFactory
from apps.nexus_core.tests.factories import TenantFactory, UserFactory
from apps.nexus_orders.models import Order, OrderStatus


# ── Helpers ─────────────────────────────────────────────────────────────────


_DEFAULT_ADDRESS = {
    'name': 'Test Customer',
    'line1': '123 Test St',
    'city': 'Bengaluru',
    'state': 'Karnataka',
    'pincode': '560001',
    'country': 'IN',
}


def _make_delivered_order(tenant, customer, b2b_account, paise, cgst=0, sgst=0, igst=0, delivered_at=None):
    """Create a minimal delivered Order for a B2B account."""
    if delivered_at is None:
        delivered_at = timezone.now() - timedelta(days=15)

    return Order.objects.create(
        tenant=tenant,
        customer=customer,
        b2b_account=b2b_account,
        order_number=f'ORD-{uuid.uuid4().hex[:8].upper()}',
        status=OrderStatus.DELIVERED,
        delivered_at=delivered_at,
        grand_total_paise=paise,
        subtotal_paise=paise - cgst - sgst - igst,
        cgst_paise=cgst,
        sgst_paise=sgst,
        igst_paise=igst,
        tax_paise=cgst + sgst + igst,
        channel='MANUAL',
        payment_method='PREPAID',
        shipping_address=_DEFAULT_ADDRESS,
    )


# ── Fixtures ─────────────────────────────────────────────────────────────────


@pytest.fixture
def tenant(db):
    return TenantFactory()


@pytest.fixture
def b2b_customer(tenant):
    return CustomerFactory(tenant=tenant)


@pytest.fixture
def b2b_account(tenant, b2b_customer):
    return B2BAccountFactory(
        tenant=tenant,
        customer=b2b_customer,
        consolidation_enabled=True,
        billing_contact_email='billing@acmecorp.com',
        outstanding_paise=0,
    )


@pytest.fixture
def prior_month_dates():
    """Return (year, month) for the prior calendar month."""
    now = timezone.now()
    if now.month == 1:
        return now.year - 1, 12
    return now.year, now.month - 1


# ── Tests ────────────────────────────────────────────────────────────────────


class TestConsolidatedInvoicing:

    def test_12_orders_produce_single_invoice_with_12_lines(
        self, db, tenant, b2b_account, b2b_customer, prior_month_dates
    ):
        """B2B-060: 12 delivered orders → 1 ConsolidatedInvoice with 12 line_items."""
        year, month = prior_month_dates
        import calendar
        first_day = timezone.datetime(year, month, 1, tzinfo=timezone.utc)
        delivered_at = first_day + timedelta(days=10)

        for i in range(12):
            _make_delivered_order(
                tenant=tenant,
                customer=b2b_customer,
                b2b_account=b2b_account,
                paise=100_000 * (i + 1),
                delivered_at=delivered_at,
            )

        from apps.nexus_b2b.tasks import consolidate_b2b_invoices
        with patch('apps.nexus_core.services.event_bus.EventBus.publish'):
            with patch('apps.nexus_b2b.tasks._email_consolidated_invoice'):
                consolidate_b2b_invoices(
                    tenant_id=str(tenant.id),
                    year=year,
                    month=month,
                )

        invoices = ConsolidatedInvoice.objects.filter(
            tenant=tenant, b2b_account=b2b_account,
            period_year=year, period_month=month,
        )
        assert invoices.count() == 1
        inv = invoices.first()
        assert len(inv.line_items_json) == 12

    def test_sum_of_rows_equals_sum_of_orders(
        self, db, tenant, b2b_account, b2b_customer, prior_month_dates
    ):
        """Sum of line_item total_paise must equal sum of all order grand_totals."""
        year, month = prior_month_dates
        import calendar
        first_day = timezone.datetime(year, month, 1, tzinfo=timezone.utc)
        delivered_at = first_day + timedelta(days=5)

        expected_total = 0
        for i in range(5):
            order_total = 200_000 + i * 50_000
            _make_delivered_order(
                tenant=tenant,
                customer=b2b_customer,
                b2b_account=b2b_account,
                paise=order_total,
                delivered_at=delivered_at,
            )
            expected_total += order_total

        from apps.nexus_b2b.tasks import consolidate_b2b_invoices
        with patch('apps.nexus_core.services.event_bus.EventBus.publish'):
            with patch('apps.nexus_b2b.tasks._email_consolidated_invoice'):
                consolidate_b2b_invoices(
                    tenant_id=str(tenant.id),
                    year=year,
                    month=month,
                )

        inv = ConsolidatedInvoice.objects.get(
            tenant=tenant, b2b_account=b2b_account,
            period_year=year, period_month=month,
        )
        row_total = sum(row['total_paise'] for row in inv.line_items_json)
        assert row_total == expected_total
        assert inv.total_paise == expected_total

    def test_gst_preserved_per_order_not_recomputed(
        self, db, tenant, b2b_account, b2b_customer, prior_month_dates
    ):
        """CGST/SGST/IGST must be summed from individual orders, not recomputed."""
        year, month = prior_month_dates
        import calendar
        first_day = timezone.datetime(year, month, 1, tzinfo=timezone.utc)
        delivered_at = first_day + timedelta(days=7)

        # Create 3 orders with known tax values
        tax_data = [
            (500_000, 45_000, 45_000, 0),
            (300_000, 27_000, 27_000, 0),
            (200_000, 0, 0, 36_000),
        ]
        expected_cgst = expected_sgst = expected_igst = 0
        for total, cgst, sgst, igst in tax_data:
            _make_delivered_order(
                tenant=tenant,
                customer=b2b_customer,
                b2b_account=b2b_account,
                paise=total,
                cgst=cgst,
                sgst=sgst,
                igst=igst,
                delivered_at=delivered_at,
            )
            expected_cgst += cgst
            expected_sgst += sgst
            expected_igst += igst

        from apps.nexus_b2b.tasks import consolidate_b2b_invoices
        with patch('apps.nexus_core.services.event_bus.EventBus.publish'):
            with patch('apps.nexus_b2b.tasks._email_consolidated_invoice'):
                consolidate_b2b_invoices(
                    tenant_id=str(tenant.id),
                    year=year,
                    month=month,
                )

        inv = ConsolidatedInvoice.objects.get(
            tenant=tenant, b2b_account=b2b_account,
            period_year=year, period_month=month,
        )
        assert inv.cgst_paise == expected_cgst
        assert inv.sgst_paise == expected_sgst
        assert inv.igst_paise == expected_igst

    def test_outstanding_balance_updated(
        self, db, tenant, b2b_account, b2b_customer, prior_month_dates
    ):
        """B2B account outstanding_paise must increase by consolidated invoice total."""
        year, month = prior_month_dates
        import calendar
        first_day = timezone.datetime(year, month, 1, tzinfo=timezone.utc)
        delivered_at = first_day + timedelta(days=10)

        total_paise = 0
        for i in range(3):
            order_total = 500_000
            _make_delivered_order(
                tenant=tenant,
                customer=b2b_customer,
                b2b_account=b2b_account,
                paise=order_total,
                delivered_at=delivered_at,
            )
            total_paise += order_total

        initial_outstanding = b2b_account.outstanding_paise

        from apps.nexus_b2b.tasks import consolidate_b2b_invoices
        with patch('apps.nexus_core.services.event_bus.EventBus.publish'):
            with patch('apps.nexus_b2b.tasks._email_consolidated_invoice'):
                consolidate_b2b_invoices(
                    tenant_id=str(tenant.id),
                    year=year,
                    month=month,
                )

        b2b_account.refresh_from_db()
        assert b2b_account.outstanding_paise == initial_outstanding + total_paise

    def test_no_invoice_for_consolidation_disabled(
        self, db, tenant, prior_month_dates
    ):
        """B2B account with consolidation_enabled=False must NOT get a consolidated invoice."""
        year, month = prior_month_dates
        import calendar
        first_day = timezone.datetime(year, month, 1, tzinfo=timezone.utc)
        delivered_at = first_day + timedelta(days=5)

        # Use a separate customer to avoid OneToOne conflict with b2b_account fixture
        other_customer = CustomerFactory(tenant=tenant)
        no_cons_account = B2BAccountFactory(
            tenant=tenant,
            customer=other_customer,
            consolidation_enabled=False,
        )
        _make_delivered_order(
            tenant=tenant,
            customer=other_customer,
            b2b_account=no_cons_account,
            paise=500_000,
            delivered_at=delivered_at,
        )

        from apps.nexus_b2b.tasks import consolidate_b2b_invoices
        with patch('apps.nexus_core.services.event_bus.EventBus.publish'):
            with patch('apps.nexus_b2b.tasks._email_consolidated_invoice'):
                consolidate_b2b_invoices(
                    tenant_id=str(tenant.id),
                    year=year,
                    month=month,
                )

        assert not ConsolidatedInvoice.objects.filter(
            tenant=tenant, b2b_account=no_cons_account,
        ).exists()

    def test_idempotent_no_duplicate_on_second_run(
        self, db, tenant, b2b_account, b2b_customer, prior_month_dates
    ):
        """Running consolidate_b2b_invoices twice for same month must not create duplicates."""
        year, month = prior_month_dates
        import calendar
        first_day = timezone.datetime(year, month, 1, tzinfo=timezone.utc)
        delivered_at = first_day + timedelta(days=10)

        _make_delivered_order(
            tenant=tenant,
            customer=b2b_customer,
            b2b_account=b2b_account,
            paise=1_000_000,
            delivered_at=delivered_at,
        )

        from apps.nexus_b2b.tasks import consolidate_b2b_invoices
        with patch('apps.nexus_core.services.event_bus.EventBus.publish'):
            with patch('apps.nexus_b2b.tasks._email_consolidated_invoice'):
                consolidate_b2b_invoices(
                    tenant_id=str(tenant.id),
                    year=year,
                    month=month,
                )
                consolidate_b2b_invoices(
                    tenant_id=str(tenant.id),
                    year=year,
                    month=month,
                )

        count = ConsolidatedInvoice.objects.filter(
            tenant=tenant, b2b_account=b2b_account,
            period_year=year, period_month=month,
        ).count()
        assert count == 1, f"Expected 1 invoice, got {count}"
