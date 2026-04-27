import logging
from decimal import Decimal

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
    from apps.nexus_orders.ingest.marketplace import MarketplaceIngest

    synced_marketplace_orders = 0
    synced_oms_orders = 0

    for tenant in Tenant.objects.filter(is_active=True):
        set_current_tenant(tenant)
        try:
            from apps.nexus_marketplace.services.amazon_sync import pull_orders
            amazon_orders = pull_orders(tenant)

            for ao in amazon_orders:
                # Always upsert the MarketplaceOrder record
                _upsert_marketplace_order(tenant, 'AMAZON_IN', ao)
                synced_marketplace_orders += 1

                # For MFN orders, also create nexus_orders.Order
                fulfilment_channel = ao.get('FulfillmentChannel', 'MFN')
                if fulfilment_channel == 'MFN':
                    try:
                        _ingest_amazon_oms_order(tenant, ao)
                        synced_oms_orders += 1
                    except Exception:
                        logger.exception(
                            'OMS order creation failed for Amazon order %s',
                            ao.get('AmazonOrderId'),
                        )

        except Exception:
            logger.exception('sync_all_platforms: Amazon sync failed for tenant %s', tenant.id)

        try:
            from apps.nexus_marketplace.services.flipkart_sync import pull_orders as flipkart_pull_orders
            flipkart_orders = flipkart_pull_orders(tenant)

            for fo in flipkart_orders:
                _upsert_marketplace_order(tenant, 'FLIPKART', fo)
                synced_marketplace_orders += 1
                try:
                    _ingest_flipkart_oms_order(tenant, fo)
                    synced_oms_orders += 1
                except Exception:
                    logger.exception(
                        'OMS order creation failed for Flipkart order %s',
                        fo.get('orderId'),
                    )

        except Exception:
            logger.exception('sync_all_platforms: Flipkart sync failed for tenant %s', tenant.id)

    logger.info(
        'sync_all_platforms: %d marketplace orders, %d OMS orders created',
        synced_marketplace_orders, synced_oms_orders,
    )
    return {
        'synced_marketplace_orders': synced_marketplace_orders,
        'synced_oms_orders': synced_oms_orders,
    }


def _extract_primary_line(order_data: dict) -> dict:
    """
    Extract the first/primary order line from a platform payload.
    Handles Amazon SP-API (OrderItems), Flipkart (items), Meesho, etc.
    Returns a normalized dict: sku, qty, price_paise, commission_paise,
    fulfilment_fee_paise, storage_fee_paise, net_payout_paise.
    """
    items = (
        order_data.get('OrderItems')
        or order_data.get('items')
        or order_data.get('line_items')
        or []
    )
    first = items[0] if items else {}

    def _to_paise(val) -> int:
        try:
            if isinstance(val, dict):
                amt = val.get('Amount') or val.get('amount') or 0
            else:
                amt = val
            if amt is None:
                return 0
            return int(Decimal(str(amt)) * 100)
        except (TypeError, ValueError):
            return 0

    return {
        'sku': first.get('SellerSKU') or first.get('sku') or first.get('seller_sku') or '',
        'qty': int(first.get('QuantityOrdered') or first.get('quantity') or first.get('qty') or 1),
        'price_paise': _to_paise(
            first.get('ItemPrice') or first.get('selling_price') or first.get('price')
        ),
        'commission_paise': _to_paise(
            first.get('ItemTaxWithheld')
            or order_data.get('CommissionAmount')
            or order_data.get('commission')
        ),
        'fulfilment_fee_paise': _to_paise(
            order_data.get('FulfillmentFee') or order_data.get('fulfilment_fee')
        ),
        'storage_fee_paise': _to_paise(
            order_data.get('StorageFee') or order_data.get('storage_fee')
        ),
    }


def _upsert_marketplace_order(tenant, platform: str, order_data: dict):
    """Idempotent: create or update MarketplaceOrder from raw platform data."""
    from apps.nexus_marketplace.models import MarketplaceOrder
    external_id = order_data.get('AmazonOrderId', order_data.get('id', ''))
    if not external_id:
        return

    parsed = _extract_primary_line(order_data)
    net_payout = max(
        0,
        parsed['price_paise'] * parsed['qty']
        - parsed['commission_paise']
        - parsed['fulfilment_fee_paise']
        - parsed['storage_fee_paise'],
    )

    # Try to link to an existing variant via SKU
    variant_id = None
    try:
        if parsed['sku']:
            from apps.nexus_products.models import ProductVariant
            v = ProductVariant.objects.filter(
                tenant=tenant, sku=parsed['sku'],
            ).first()
            variant_id = v.pk if v else None
    except Exception:
        variant_id = None

    # Map platform status from payload
    raw_status = (
        order_data.get('OrderStatus') or order_data.get('status') or 'CONFIRMED'
    ).upper()
    status_map = {
        'PENDING': 'PENDING',
        'UNSHIPPED': 'CONFIRMED',
        'CONFIRMED': 'CONFIRMED',
        'SHIPPED': 'SHIPPED',
        'DELIVERED': 'DELIVERED',
        'CANCELED': 'CANCELLED',
        'CANCELLED': 'CANCELLED',
        'RETURNED': 'RETURNED',
    }
    mapped_status = status_map.get(raw_status, 'CONFIRMED')

    # Prefer platform-supplied order_date; fall back to now
    order_dt = order_data.get('PurchaseDate') or order_data.get('order_date')
    try:
        from django.utils.dateparse import parse_datetime
        order_date = parse_datetime(order_dt) if isinstance(order_dt, str) else order_dt
    except Exception:
        order_date = None
    if not order_date:
        order_date = timezone.now()

    MarketplaceOrder.objects.all_tenants().update_or_create(
        tenant=tenant, platform=platform, external_order_id=external_id,
        defaults={
            'sku': parsed['sku'],
            'variant_id': variant_id,
            'qty': parsed['qty'],
            'selling_price_paise': parsed['price_paise'],
            'commission_paise': parsed['commission_paise'],
            'fulfilment_fee_paise': parsed['fulfilment_fee_paise'],
            'storage_fee_paise': parsed['storage_fee_paise'],
            'net_payout_paise': net_payout,
            'status': mapped_status,
            'order_date': order_date,
        }
    )


def _ingest_amazon_oms_order(tenant, amazon_order: dict):
    """
    Create a nexus_orders.Order for an Amazon MFN order.
    Idempotent: checks external_order_id before creating.
    """
    from apps.nexus_orders.models import Order
    amazon_order_id = amazon_order.get('AmazonOrderId', '')
    if not amazon_order_id:
        return

    # Idempotency: don't create duplicate
    if Order.objects.filter(
        tenant=tenant, external_order_id=amazon_order_id, is_deleted=False
    ).exists():
        return

    # Pull order items from SP-API (separate call needed)
    # For now, ingest with empty items — items will be filled by a separate task
    # Full item pull requires: GET /orders/v0/orders/{orderId}/orderItems
    from apps.nexus_orders.ingest.marketplace import MarketplaceIngest
    MarketplaceIngest.ingest_amazon_order(tenant, amazon_order)


def _ingest_flipkart_oms_order(tenant, flipkart_order: dict):
    """
    Create a nexus_orders.Order for a Flipkart MFN order.
    Idempotent: checks external_order_id before creating.
    """
    from apps.nexus_orders.models import Order
    order_id = flipkart_order.get('orderId', '')
    if not order_id:
        return
    if Order.objects.filter(
        tenant=tenant, external_order_id=order_id, is_deleted=False
    ).exists():
        return
    from apps.nexus_orders.ingest.marketplace import MarketplaceIngest
    MarketplaceIngest.ingest_flipkart_order(tenant, flipkart_order)


@shared_task(bind=True, max_retries=2)
def sync_platform_products(self, tenant_id: str, platform: str, direction: str = 'BOTH', triggered_by_id: str = None):
    """
    Orchestrate product sync for a single platform and direction.
    direction: 'PUSH' | 'PULL' | 'BOTH'
    Creates a MarketplaceSyncLog, calls the appropriate service, then updates the log.
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_core.managers import set_current_tenant
    from apps.nexus_marketplace.models import MarketplaceSyncLog
    from django.utils import timezone

    try:
        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
    except Exception as exc:
        logger.error('sync_platform_products: tenant %s not found: %s', tenant_id, exc)
        return

    triggered_by = None
    if triggered_by_id:
        try:
            from django.contrib.auth import get_user_model
            triggered_by = get_user_model().objects.get(pk=triggered_by_id)
        except Exception:
            pass

    sync_log = MarketplaceSyncLog.objects.create(
        tenant=tenant,
        platform=platform,
        direction=direction,
        status='RUNNING',
        triggered_by=triggered_by,
    )

    try:
        result = _run_platform_sync(tenant, platform, direction)

        errors = result.get('errors', [])
        pushed = result.get('pushed', 0)
        pulled = result.get('pulled', 0)
        total = pushed + pulled + len(errors)
        success_count = pushed + pulled
        error_count = len(errors)
        status = 'SUCCESS' if error_count == 0 else ('PARTIAL' if success_count > 0 else 'FAILED')

        MarketplaceSyncLog.objects.filter(pk=sync_log.pk).update(
            status=status,
            completed_at=timezone.now(),
            total_items=total,
            success_count=success_count,
            error_count=error_count,
            error_details=errors,
        )
        logger.info(
            'sync_platform_products: %s %s done — pushed=%d pulled=%d errors=%d',
            platform, direction, pushed, pulled, error_count,
        )
        return {'log_id': str(sync_log.id), 'status': status, 'pushed': pushed, 'pulled': pulled}

    except Exception as exc:
        logger.error('sync_platform_products: %s %s failed: %s', platform, direction, exc)
        MarketplaceSyncLog.objects.filter(pk=sync_log.pk).update(
            status='FAILED',
            completed_at=timezone.now(),
            error_details=[{'error': str(exc)[:300]}],
        )
        raise self.retry(exc=exc, countdown=60)


def _run_platform_sync(tenant, platform: str, direction: str) -> dict:
    """Dispatch to the correct platform service based on platform name."""
    platform_upper = platform.upper()

    if platform_upper == 'SHOPIFY':
        from apps.nexus_marketplace.services.shopify_sync import sync_products_bidirectional
        return sync_products_bidirectional(tenant)

    if platform_upper in ('AMAZON_IN', 'AMAZON_AE', 'AMAZON'):
        from apps.nexus_marketplace.services.amazon_sync import sync_products_bidirectional
        return sync_products_bidirectional(tenant)

    if platform_upper == 'FLIPKART':
        from apps.nexus_marketplace.services.flipkart_sync import sync_products_bidirectional
        return sync_products_bidirectional(tenant)

    logger.warning('_run_platform_sync: no sync handler for platform %s', platform)
    return {'pushed': 0, 'pulled': 0, 'errors': [{'error': f'No handler for platform {platform}'}]}


@shared_task
def sync_all_platform_products(tenant_id: str):
    """
    Dispatch sync_platform_products for each platform that has credentials configured
    for the given tenant.
    """
    from apps.nexus_core.models import Tenant, TenantSettings
    from apps.nexus_core.managers import set_current_tenant

    try:
        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
    except Exception as exc:
        logger.error('sync_all_platform_products: tenant %s not found: %s', tenant_id, exc)
        return

    dispatched = []

    if TenantSettings.get(tenant, 'shopify_access_token', ''):
        sync_platform_products.delay(tenant_id, 'SHOPIFY', 'BOTH')
        dispatched.append('SHOPIFY')

    if TenantSettings.get(tenant, 'amazon_sp_refresh_token', '') or TenantSettings.get(tenant, 'amazon_sp_access_token', ''):
        sync_platform_products.delay(tenant_id, 'AMAZON_IN', 'BOTH')
        dispatched.append('AMAZON_IN')

    if TenantSettings.get(tenant, 'flipkart_client_id', ''):
        sync_platform_products.delay(tenant_id, 'FLIPKART', 'BOTH')
        dispatched.append('FLIPKART')

    logger.info('sync_all_platform_products: dispatched for %s', dispatched)
    return {'dispatched': dispatched}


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


@shared_task(bind=True, max_retries=3)
def push_awb_to_marketplace(self, order_id: str, tenant_id: str):
    """
    Push AWB (shipment tracking number) back to the originating marketplace
    when an order is marked as shipped.

    Handles:
    - Amazon: SP-API confirmShipment
    - Shopify: fulfillment creation via REST API
    - Flipkart: manifest shipment API (future)

    Called by: on_order_shipped in nexus_orders.tasks
    """
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_orders.models import Order, OrderChannel

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        order = Order.objects.get(id=order_id, tenant=tenant)

        # Only relevant for marketplace-sourced orders
        marketplace_channels = {
            OrderChannel.AMAZON,
            OrderChannel.FLIPKART,
            OrderChannel.MEESHO,
            OrderChannel.BLINKIT,
            OrderChannel.ZEPTO,
            OrderChannel.SWIGGY,
        }
        if order.channel not in marketplace_channels:
            logger.debug('Order %s channel=%s — not a marketplace order, skipping AWB push',
                         order.order_number, order.channel)
            return

        # Get AWB from most recent shipment
        awb = ''
        carrier_code = ''
        try:
            from apps.nexus_logistics.models import Shipment
            shipment = Shipment.objects.filter(
                order=order, tenant=tenant, is_deleted=False
            ).order_by('-created_at').first()
            if shipment:
                awb = shipment.awb or ''
                carrier_code = shipment.carrier.code if shipment.carrier else ''
        except Exception:
            logger.warning('Could not retrieve shipment for order %s', order_id)

        if not awb:
            logger.warning('No AWB found for order %s — cannot push to marketplace', order_id)
            return

        # Dispatch to channel-specific handler
        if order.channel == OrderChannel.AMAZON:
            _push_awb_to_amazon(tenant, order, awb, carrier_code)
        elif order.channel == OrderChannel.FLIPKART:
            logger.info('Flipkart AWB push stub for order %s AWB %s — implement when Flipkart API ready',
                        order.order_number, awb)
        else:
            logger.info('AWB push not implemented for channel=%s order=%s AWB=%s',
                        order.channel, order.order_number, awb)

    except Exception as exc:
        logger.exception('push_awb_to_marketplace failed for order %s', order_id)
        raise self.retry(exc=exc, countdown=120)


def _push_awb_to_amazon(tenant, order, awb: str, carrier_code: str):
    """
    Confirm shipment to Amazon via SP-API.
    POST /orders/v0/orders/{amazonOrderId}/shipment
    """
    import requests
    from apps.nexus_marketplace.services.amazon_sync import _get_valid_access_token
    from apps.nexus_core.models import TenantSettings

    access_token = _get_valid_access_token(tenant)
    marketplace_id = TenantSettings.get(tenant, 'amazon_marketplace_id', 'A21TJRUUN4KGV')

    if not access_token:
        logger.warning('Amazon SP-API not configured for tenant %s — AWB push skipped', tenant.id)
        return

    # Get Amazon order ID from source_metadata
    source_meta = order.source_metadata or {}
    amazon_order_id = source_meta.get('amazon_order_id') or order.external_order_id or ''
    if not amazon_order_id:
        logger.warning('No amazon_order_id for order %s — skipping AWB push', order.order_number)
        return

    # Map Nexus carrier codes to Amazon carrier codes
    CARRIER_MAP = {
        'SHIPROCKET': 'Other',
        'DELHIVERY': 'Delhivery',
        'BLUEDART': 'Blue Dart',
        'FEDEX': 'FedEx',
        'DTDC': 'DTDC',
        'ECOM_EXPRESS': 'Ecom Express',
    }
    amazon_carrier = CARRIER_MAP.get(carrier_code.upper(), 'Other')

    url = f'https://sellingpartnerapi-fe.amazon.com/orders/v0/orders/{amazon_order_id}/shipment'
    headers = {
        'x-amz-access-token': access_token,
        'Content-Type': 'application/json',
        'x-amz-marketplace-id': marketplace_id,
    }
    payload = {
        'marketplaceId': marketplace_id,
        'carrierCode': amazon_carrier,
        'trackingNumber': awb,
        'shippingMethod': 'Standard',
        'orderItems': [
            {
                'orderItemId': item.get('amazon_order_item_id', ''),
                'quantity': item.get('quantity', 1),
            }
            for item in (order.source_metadata or {}).get('order_items', [])
        ],
    }

    try:
        r = requests.post(url, json=payload, headers=headers, timeout=20)
        r.raise_for_status()
        logger.info('AWB %s pushed to Amazon for order %s', awb, order.order_number)
    except Exception as exc:
        logger.error('Amazon AWB push failed for order %s: %s', order.order_number, exc)
        raise
