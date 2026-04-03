"""
Celery Beat tasks for marketplace data sync and P&L calculation.
"""

import logging

from celery import shared_task

logger = logging.getLogger(__name__)


@shared_task
def sync_all_platforms():
    """
    Triggered every 15 min by Celery Beat.
    Syncs orders and inventory from all active marketplace platforms.
    """
    logger.info("sync_all_platforms: stub — full implementation in Batch 5")
    return {'status': 'stub', 'synced': 0}


@shared_task(bind=True, max_retries=3)
def sync_platform_inventory(self, tenant_id: str, platform: str):
    """Sync inventory levels from platform API."""
    try:
        from apps.nexus_core.models import Tenant
        tenant = Tenant.objects.get(id=tenant_id)
        logger.info("Syncing %s inventory for tenant %s", platform, tenant.name)
        # Platform-specific API calls will be implemented per carrier
    except Exception as exc:
        logger.exception("Platform inventory sync failed: %s %s", tenant_id, platform)
        raise self.retry(exc=exc, countdown=300)


@shared_task(bind=True, max_retries=3)
def calculate_daily_pnl(self, tenant_id: str, platform: str, date_str: str):
    """Calculate true margin P&L for a platform/date."""
    try:
        from datetime import date as date_type

        from apps.nexus_core.models import Tenant
        from apps.nexus_marketplace.models import MarketplaceOrder, MarketplacePnL, PlatformFee

        tenant = Tenant.objects.get(id=tenant_id)
        calc_date = date_type.fromisoformat(date_str)

        # Get all orders for the platform on this date
        orders = MarketplaceOrder.objects.all_tenants().filter(
            tenant=tenant, platform=platform,
            order_date__date=calc_date, status='DELIVERED',
        )

        # Group by SKU
        sku_data: dict[str, dict] = {}
        for order in orders:
            if order.sku not in sku_data:
                sku_data[order.sku] = {
                    'revenue': 0, 'commission': 0,
                    'fulfilment': 0, 'qty': 0,
                }
            sku_data[order.sku]['revenue'] += order.selling_price_paise
            sku_data[order.sku]['commission'] += order.commission_paise
            sku_data[order.sku]['fulfilment'] += order.fulfilment_fee_paise
            sku_data[order.sku]['qty'] += order.qty

        # Get platform fees
        fees = PlatformFee.objects.all_tenants().filter(
            tenant=tenant, platform=platform, date=calc_date,
        )
        for fee in fees:
            if fee.sku in sku_data:
                sku_data[fee.sku].setdefault('storage', 0)
                sku_data[fee.sku]['storage'] += fee.total_fees_paise

        # Create/update P&L records
        for sku, data in sku_data.items():
            revenue = data['revenue']
            total_costs = data['commission'] + data['fulfilment'] + data.get('storage', 0)
            margin = revenue - total_costs
            margin_pct = (margin / revenue * 100) if revenue > 0 else 0

            MarketplacePnL.objects.all_tenants().update_or_create(
                tenant=tenant, platform=platform, sku=sku,
                period='DAILY', period_date=calc_date,
                defaults={
                    'revenue_paise': revenue,
                    'commission_paise': data['commission'],
                    'fulfilment_fee_paise': data['fulfilment'],
                    'storage_fee_paise': data.get('storage', 0),
                    'true_margin_paise': margin,
                    'true_margin_pct': round(margin_pct, 2),
                },
            )

        logger.info(
            "P&L calculated: tenant=%s platform=%s date=%s skus=%d",
            tenant.name, platform, date_str, len(sku_data),
        )

    except Exception as exc:
        logger.exception("P&L calculation failed: %s %s %s", tenant_id, platform, date_str)
        raise self.retry(exc=exc, countdown=300)
