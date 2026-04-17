"""
ReportEngine — computes domain-specific reports as structured dicts.

Each domain method returns:
  {"columns": [...], "rows": [...], "summary": {...}, "generated_at": "ISO datetime"}

All queries are tenant-scoped. Date range defaults to last 30 days if not specified.
"""
import logging
from datetime import timedelta
from django.db.models import Avg, Count, Q, Sum
from django.utils import timezone

logger = logging.getLogger(__name__)

DEFAULT_DAYS = 30


class ReportEngine:

    @classmethod
    def compute(cls, template, run) -> dict:
        """Dispatch to the correct domain report method."""
        filters = {**(template.filters_json or {}), **(run.filters_snapshot or {})}
        tenant  = template.tenant
        method  = getattr(cls, f'_report_{template.domain.lower()}', None)
        if not method:
            raise ValueError(f'Unknown report domain: {template.domain}')
        return method(tenant, filters)

    # ── Sales ──────────────────────────────────────────────────────────

    @classmethod
    def _report_sales(cls, tenant, filters: dict) -> dict:
        from apps.nexus_orders.models import Order, OrderStatus
        start, end = cls._date_range(filters)
        qs = Order.objects.filter(tenant=tenant, created_at__range=(start, end), is_deleted=False)
        summary = qs.aggregate(
            total_orders=Count('id'),
            confirmed=Count('id', filter=Q(status=OrderStatus.CONFIRMED)),
            delivered=Count('id', filter=Q(status=OrderStatus.DELIVERED)),
            cancelled=Count('id', filter=Q(status=OrderStatus.CANCELLED)),
            gross_revenue=Sum('grand_total_paise'),
            avg_order_value=Avg('grand_total_paise'),
        )
        rows = list(
            qs.values('order_number', 'status', 'channel', 'grand_total_paise',
                      'payment_method', 'is_cod', 'created_at')
              .order_by('-created_at')[:5000]
        )
        return {
            'columns': ['order_number','status','channel','grand_total_paise','payment_method','is_cod','created_at'],
            'rows': rows,
            'summary': summary,
            'generated_at': timezone.now().isoformat(),
        }

    # ── Inventory ──────────────────────────────────────────────────────

    @classmethod
    def _report_inventory(cls, tenant, filters: dict) -> dict:
        from apps.nexus_inventory.models import StockBalance
        qs = StockBalance.objects.filter(tenant=tenant, is_deleted=False)
        summary = qs.aggregate(
            total_skus=Count('id'),
            total_available=Sum('qty_on_hand') - Sum('qty_reserved'),
            total_reserved=Sum('qty_reserved'),
            total_inbound=Sum('qty_incoming'),
        )
        rows = list(
            qs.values('product__sku', 'product__name', 'warehouse_id',
                      'qty_on_hand', 'qty_reserved', 'qty_incoming')
              .order_by('product__sku')[:5000]
        )
        # Map qty_on_hand to qty_available in rows for consistency
        for row in rows:
            row['qty_available'] = max(0, (row.get('qty_on_hand') or 0) - (row.get('qty_reserved') or 0))
        return {
            'columns': ['product__sku','product__name','warehouse_id','qty_available','qty_reserved','qty_incoming'],
            'rows': rows,
            'summary': summary,
            'generated_at': timezone.now().isoformat(),
        }

    # ── Operations / Logistics ──────────────────────────────────────────

    @classmethod
    def _report_operations(cls, tenant, filters: dict) -> dict:
        from apps.nexus_logistics.models import NDR, Shipment
        start, end = cls._date_range(filters)
        qs = Shipment.objects.filter(tenant=tenant, created_at__range=(start, end), is_deleted=False)
        summary = qs.aggregate(
            total_shipments=Count('id'),
            delivered=Count('id', filter=Q(status='DELIVERED')),
            rto=Count('id', filter=Q(status__in=['RTO_INITIATED','RTO_IN_TRANSIT','RTO_DELIVERED'])),
            ndr_open=Count('id', filter=Q(status='NDR')),
        )
        summary['ndr_total'] = NDR.objects.filter(tenant=tenant, created_at__range=(start, end)).count()
        rows = list(
            qs.values('awb','status','carrier__code','order__order_number',
                      'created_at','delivered_at')
              .order_by('-created_at')[:5000]
        )
        return {
            'columns': ['awb','status','carrier__code','order__order_number','created_at','delivered_at'],
            'rows': rows,
            'summary': summary,
            'generated_at': timezone.now().isoformat(),
        }

    # ── Customers ───────────────────────────────────────────────────────

    @classmethod
    def _report_customers(cls, tenant, filters: dict) -> dict:
        from apps.nexus_customers.models import Customer
        qs = Customer.objects.filter(tenant=tenant, is_deleted=False)
        summary = qs.aggregate(
            total_customers=Count('id'),
            champions=Count('id', filter=Q(rfm_segment='CHAMPION')),
            loyal=Count('id', filter=Q(rfm_segment='LOYAL')),
            at_risk=Count('id', filter=Q(rfm_segment='AT_RISK')),
            lost=Count('id', filter=Q(rfm_segment='LOST')),
            total_ltv=Sum('lifetime_value'),
        )
        rows = list(
            qs.values('phone','name','rfm_segment','rfm_score','lifetime_value',
                      'source_channel','first_order_at','last_order_at')
              .order_by('-lifetime_value')[:5000]
        )
        return {
            'columns': ['phone','name','rfm_segment','rfm_score','lifetime_value','source_channel','first_order_at','last_order_at'],
            'rows': rows,
            'summary': summary,
            'generated_at': timezone.now().isoformat(),
        }

    # ── Finance ──────────────────────────────────────────────────────────

    @classmethod
    def _report_finance(cls, tenant, filters: dict) -> dict:
        from apps.nexus_finance.models import Invoice
        from apps.nexus_payments.models import CODRemittance
        start, end = cls._date_range(filters)
        inv_qs = Invoice.objects.filter(tenant=tenant, created_at__range=(start, end), is_deleted=False)
        summary = inv_qs.aggregate(
            total_invoices=Count('id'),
            total_revenue=Sum('grand_total_paise'),
            total_cgst=Sum('cgst_paise'),
            total_sgst=Sum('sgst_paise'),
            total_igst=Sum('igst_paise'),
        )
        cod_summary = CODRemittance.objects.filter(
            tenant=tenant, created_at__range=(start, end)
        ).aggregate(
            cod_expected=Sum('expected_paise'),
            cod_received=Sum('received_paise'),
            cod_discrepancy=Sum('discrepancy_paise'),
        )
        summary.update(cod_summary)
        rows = list(
            inv_qs.values('number','order_id','grand_total_paise',
                          'cgst_paise','sgst_paise','igst_paise','created_at')
                  .order_by('-created_at')[:5000]
        )

        # Add marketplace P&L summary
        marketplace_pnl = {}
        try:
            from apps.nexus_marketplace.models import MarketplacePnL
            pnl_qs = MarketplacePnL.objects.filter(
                tenant=tenant, period='DAILY', period_date__range=(start.date(), end.date())
            )
            from django.db.models import Sum
            pnl_agg = pnl_qs.aggregate(
                total_revenue=Sum('revenue_paise'),
                total_commission=Sum('commission_paise'),
                total_fulfilment=Sum('fulfilment_fee_paise'),
                total_storage=Sum('storage_fee_paise'),
                total_margin=Sum('true_margin_paise'),
            )
            marketplace_pnl = {k: v or 0 for k, v in pnl_agg.items()}
        except Exception:
            pass

        # Merge into summary
        summary.update({'marketplace_pnl': marketplace_pnl})

        return {
            'columns': ['number','order_id','grand_total_paise','cgst_paise','sgst_paise','igst_paise','created_at'],
            'rows': rows,
            'summary': summary,
            'generated_at': timezone.now().isoformat(),
        }

    # ── Helpers ──────────────────────────────────────────────────────────

    @staticmethod
    def _date_range(filters: dict):
        now   = timezone.now()
        dr    = filters.get('date_range', 'LAST_30_DAYS')
        if dr == 'LAST_7_DAYS':
            start = now - timedelta(days=7)
        elif dr == 'MTD':
            start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        elif dr == 'YTD':
            start = now.replace(month=1, day=1, hour=0, minute=0, second=0, microsecond=0)
        elif dr == 'CUSTOM':
            from datetime import datetime
            start = datetime.fromisoformat(filters.get('start_date', (now - timedelta(days=30)).isoformat()))
            end   = datetime.fromisoformat(filters.get('end_date', now.isoformat()))
            return start, end
        else:  # LAST_30_DAYS default
            start = now - timedelta(days=30)
        return start, now
