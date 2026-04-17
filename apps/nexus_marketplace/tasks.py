import logging
from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task
def sync_all_platforms():
    """
    Celery Beat — every 15 minutes.
    For every active tenant, pulls new orders from all configured platforms
    and pushes inventory updates.
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_core.managers import set_current_tenant
    synced_orders = synced_inventory = 0
    for tenant in Tenant.objects.filter(is_active=True):
        set_current_tenant(tenant)
        try:
            # Amazon order pull
            from apps.nexus_marketplace.services.amazon_sync import pull_orders
            amazon_orders = pull_orders(tenant)
            for ao in amazon_orders:
                _upsert_marketplace_order(tenant, 'AMAZON_IN', ao)
                synced_orders += 1
        except Exception:
            logger.exception('sync_all_platforms: Amazon pull failed for tenant %s', tenant.id)
    logger.info('sync_all_platforms: %d orders, %d inventory syncs', synced_orders, synced_inventory)
    return {'synced_orders': synced_orders, 'synced_inventory': synced_inventory}


def _upsert_marketplace_order(tenant, platform: str, order_data: dict):
    """Idempotent: create or update MarketplaceOrder from raw platform data."""
    from apps.nexus_marketplace.models import MarketplaceOrder
    external_id = order_data.get('AmazonOrderId', order_data.get('id', ''))
    if not external_id:
        return
    MarketplaceOrder.objects.all_tenants().update_or_create(
        tenant=tenant, platform=platform, external_order_id=external_id,
        defaults={
            'sku': '',
            'qty': 1,
            'selling_price_paise': 0,
            'status': 'CONFIRMED',
            'order_date': timezone.now(),
        }
    )


@shared_task
def calculate_daily_pnl():
    """
    Celery Beat — daily at 01:00.
    Computes MarketplacePnL for all platforms for yesterday.
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_core.managers import set_current_tenant
    from datetime import date, timedelta
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    for tenant in Tenant.objects.filter(is_active=True):
        set_current_tenant(tenant)
        for platform in ['AMAZON_IN', 'FLIPKART', 'SHOPIFY']:
            try:
                _calc_platform_pnl(tenant, platform, yesterday)
            except Exception:
                logger.exception('calculate_daily_pnl: failed for %s %s', platform, tenant.id)


def _calc_platform_pnl(tenant, platform: str, date_str: str):
    from apps.nexus_marketplace.models import MarketplaceOrder, MarketplacePnL, PlatformFee
    from datetime import date
    calc_date = date.fromisoformat(date_str)
    orders = MarketplaceOrder.objects.filter(
        tenant=tenant, platform=platform, order_date__date=calc_date, status='DELIVERED',
    )
    sku_map: dict = {}
    for o in orders:
        sku_map.setdefault(o.sku, {'rev': 0, 'comm': 0, 'ff': 0, 'storage': 0})
        sku_map[o.sku]['rev'] += o.selling_price_paise
        sku_map[o.sku]['comm'] += o.commission_paise
        sku_map[o.sku]['ff'] += o.fulfilment_fee_paise
    fees = PlatformFee.objects.filter(tenant=tenant, platform=platform, date=calc_date)
    for f in fees:
        sku_map.setdefault(f.sku, {'rev': 0, 'comm': 0, 'ff': 0, 'storage': 0})
        sku_map[f.sku]['storage'] += f.total_fees_paise
    for sku, d in sku_map.items():
        margin = d['rev'] - d['comm'] - d['ff'] - d['storage']
        margin_pct = round(margin / d['rev'] * 100, 2) if d['rev'] > 0 else 0
        MarketplacePnL.objects.update_or_create(
            tenant=tenant, platform=platform, sku=sku, period='DAILY', period_date=calc_date,
            defaults={
                'revenue_paise': d['rev'], 'commission_paise': d['comm'],
                'fulfilment_fee_paise': d['ff'], 'storage_fee_paise': d['storage'],
                'true_margin_paise': margin, 'true_margin_pct': margin_pct,
            }
        )


@shared_task
def check_channel_health():
    """
    Celery Beat — every 5 minutes.
    Pings all active marketplace connections and updates ChannelHealth records.
    Fires channel.degraded or channel.down EventBus events on failure.
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_core.managers import set_current_tenant
    from apps.nexus_core.services.event_bus import EventBus
    from apps.nexus_marketplace.models import ChannelHealth
    from apps.nexus_marketplace.services.shopify_sync import ping as shopify_ping
    from apps.nexus_marketplace.services.amazon_sync import ping as amazon_ping

    PLATFORM_PINGS = {
        'SHOPIFY': shopify_ping,
        'AMAZON_IN': amazon_ping,
    }

    for tenant in Tenant.objects.filter(is_active=True):
        set_current_tenant(tenant)
        for platform, ping_fn in PLATFORM_PINGS.items():
            try:
                reachable, ms, error = ping_fn(tenant)
                health, _ = ChannelHealth.objects.all_tenants().update_or_create(
                    tenant=tenant, platform=platform,
                    defaults={
                        'response_ms': ms,
                        'last_checked_at': timezone.now(),
                        'error_message': error[:500] if error else '',
                    }
                )
                if not reachable:
                    ChannelHealth.objects.filter(pk=health.pk).update(
                        consecutive_failures=health.consecutive_failures + 1,
                        status='DEGRADED' if health.consecutive_failures < 3 else 'DOWN',
                    )
                    EventBus.publish(
                        tenant=tenant,
                        event_type='channel.degraded' if health.consecutive_failures < 3 else 'channel.down',
                        entity_type='ChannelHealth', entity_id=str(health.id),
                        payload={'platform': platform, 'error': error, 'consecutive_failures': health.consecutive_failures + 1},
                    )
                else:
                    ChannelHealth.objects.filter(pk=health.pk).update(
                        consecutive_failures=0, status='HEALTHY',
                    )
            except Exception:
                logger.exception('check_channel_health: error for %s on tenant %s', platform, tenant.id)
