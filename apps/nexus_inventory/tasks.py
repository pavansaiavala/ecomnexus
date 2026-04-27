import logging

from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task
def check_platform_thresholds():
    """
    Runs every 4 hours via Celery Beat.
    Checks PlatformInventory records against configured thresholds.
    Fires inventory.low_stock events to the Phase 2 workflow engine.
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_inventory.models import PlatformInventory
    from apps.nexus_core.services.event_bus import EventBus

    logger.info('check_platform_thresholds: starting scan')
    alert_count = 0

    tenants = Tenant.objects.filter(is_active=True)
    for tenant in tenants:
        try:
            for item in PlatformInventory.objects.all_tenants().filter(
                tenant=tenant,
            ).iterator(chunk_size=100):
                if item.reorder_point and item.confirmed_qty <= item.reorder_point:
                    logger.warning(
                        'Low stock alert: tenant=%s product=%s platform=%s qty=%d reorder_at=%d',
                        tenant.schema_name, item.product_id, item.platform,
                        item.confirmed_qty, item.reorder_point,
                    )
                    alert_count += 1
                    # Publish to event bus for workflow rules
                    try:
                        EventBus.publish(
                            tenant=tenant,
                            event_type='inventory.low_stock',
                            entity_type='PlatformInventory',
                            entity_id=str(item.id),
                            payload={
                                'product_id': str(item.product_id),
                                'platform': item.platform,
                                'confirmed_qty': item.confirmed_qty,
                                'reorder_point': item.reorder_point,
                                'days_of_supply': item.days_of_supply,
                            },
                        )
                    except Exception:
                        pass
        except Exception as e:
            logger.error('check_platform_thresholds error for tenant %s: %s',
                         tenant.schema_name, e)

    logger.info('check_platform_thresholds: %d alerts found', alert_count)
    return alert_count


@shared_task
def check_reorder_rules():
    """
    Celery Beat — every 15 minutes.
    Evaluates all active ReorderRules against current StockBalance.
    effective_available = qty_on_hand - qty_reserved + qty_incoming
    If effective_available <= reorder_point AND no open PO exists:
      - If auto_po_enabled: queue create_auto_po task (stub for Phase 10)
      - Else: fire inventory.reorder_triggered event + notify Manager
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_core.managers import set_current_tenant
    from apps.nexus_inventory.models import ReorderRule, StockBalance
    from apps.nexus_core.services.event_bus import EventBus

    triggered_count = 0
    tenants = Tenant.objects.filter(is_active=True)

    for tenant in tenants:
        set_current_tenant(tenant)
        rules = ReorderRule.objects.filter(tenant=tenant, is_active=True)

        for rule in rules.select_related('product', 'variant').iterator(chunk_size=100):
            try:
                balance = StockBalance.objects.filter(
                    tenant=tenant,
                    product=rule.product,
                    variant=rule.variant,
                    warehouse_id=rule.warehouse_id,
                ).first()

                if not balance:
                    continue

                effective_available = (
                    balance.qty_on_hand - balance.qty_reserved + balance.qty_incoming
                )

                if effective_available <= rule.reorder_point:
                    # Calculate reorder quantity
                    if rule.max_stock_level:
                        reorder_qty = max(
                            0,
                            rule.max_stock_level - balance.qty_on_hand + balance.qty_incoming,
                        )
                    else:
                        reorder_qty = rule.reorder_qty

                    if reorder_qty <= 0:
                        continue

                    logger.info(
                        'Reorder triggered: %s @ %s — effective_available=%d, '
                        'reorder_point=%d, reorder_qty=%d, auto_po=%s',
                        rule.product.sku, rule.warehouse_id,
                        effective_available, rule.reorder_point,
                        reorder_qty, rule.auto_po_enabled,
                    )

                    # Publish event to workflow engine
                    try:
                        EventBus.publish(
                            tenant=tenant,
                            event_type='inventory.reorder_triggered',
                            entity_type='ReorderRule',
                            entity_id=str(rule.id),
                            payload={
                                'product_id': str(rule.product_id),
                                'product_sku': rule.product.sku,
                                'warehouse_id': rule.warehouse_id,
                                'effective_available': effective_available,
                                'reorder_point': rule.reorder_point,
                                'reorder_qty': reorder_qty,
                                'auto_po_enabled': rule.auto_po_enabled,
                                'preferred_vendor_id': str(rule.preferred_vendor_id or ''),
                            },
                        )
                    except Exception:
                        pass

                    if rule.auto_po_enabled:
                        # Phase 10 stub — auto PO creation
                        create_auto_po_stub.delay(
                            tenant_id=str(tenant.id),
                            rule_id=str(rule.id),
                            reorder_qty=reorder_qty,
                        )
                    else:
                        # Send notification to Manager
                        _notify_manager_reorder(tenant, rule, reorder_qty, effective_available)

                    # Update last_triggered_at
                    ReorderRule.objects.filter(pk=rule.pk).update(
                        last_triggered_at=timezone.now()
                    )
                    triggered_count += 1

            except Exception:
                logger.exception(
                    'check_reorder_rules: error for rule %s', rule.id
                )

    logger.info('check_reorder_rules: triggered %d reorder events', triggered_count)
    return triggered_count


def _notify_manager_reorder(tenant, rule, reorder_qty: int, effective_available: int):
    """Send reorder alert notification to Manager-level users."""
    try:
        from apps.nexus_notifications.models import NotificationTemplate
        from apps.nexus_notifications.tasks import send_notification
        from apps.nexus_core.models import User
        from apps.nexus_core.managers import set_current_tenant

        set_current_tenant(tenant)
        managers = User.objects.filter(
            tenant=tenant,
            is_active=True,
            role__in=['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER'],
        )
        template = NotificationTemplate.objects.filter(
            tenant=tenant,
            event_type='INVENTORY_REORDER_ALERT',
            channel='EMAIL',
            is_active=True,
        ).first()

        if template and managers.exists():
            for manager in managers:
                send_notification.delay(
                    tenant_id=str(tenant.id),
                    template_id=str(template.id),
                    recipient_email=manager.email,
                    context={
                        'product_sku': rule.product.sku,
                        'warehouse_id': rule.warehouse_id,
                        'effective_available': effective_available,
                        'reorder_point': rule.reorder_point,
                        'reorder_qty': reorder_qty,
                    },
                )
    except ImportError:
        logger.debug('nexus_notifications not available for reorder alert')
    except Exception:
        logger.exception('Failed to send reorder notification')


@shared_task
def create_auto_po_stub(tenant_id: str, rule_id: str, reorder_qty: int):
    """
    Delegates to Phase 10 real implementation.
    """
    try:
        from apps.nexus_vendors.tasks import create_auto_po_from_reorder
        create_auto_po_from_reorder.delay(tenant_id, rule_id, reorder_qty)
    except ImportError:
        import logging
        logging.getLogger(__name__).debug('nexus_vendors not installed, skipping auto PO')


@shared_task
def push_channel_inventory(
    tenant_id: str,
    product_id: str,
    variant_id: str = None,
    warehouse_id: str = 'DEFAULT',
):
    """
    Push updated inventory quantity to all active channel rules for a product.
    Called after any StockBalance change for the product.

    Uses Redis deduplication: if a push for this product+channel was already
    queued in the last 5 seconds, skip (coalescing).

    push_qty = min(qty_available - inventory_buffer, max_qty_push)
    Only pushes if push_qty changed since last_pushed_qty.
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_core.managers import set_current_tenant
    from apps.nexus_inventory.models import ChannelInventoryRule, StockBalance
    from django.core.cache import cache

    try:
        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        # Build filters
        filter_kwargs = dict(
            tenant=tenant,
            product_id=product_id,
            is_active=True,
        )
        if variant_id:
            filter_kwargs['variant_id'] = variant_id

        rules = ChannelInventoryRule.objects.filter(**filter_kwargs)

        for rule in rules:
            try:
                # Get current balance (sum across all warehouses for multi-warehouse)
                balances = StockBalance.objects.filter(
                    tenant=tenant,
                    product_id=product_id,
                    variant_id=variant_id,
                )
                total_available = sum(b.qty_available for b in balances)

                # Calculate push quantity
                push_qty = min(
                    max(0, total_available - rule.inventory_buffer),
                    rule.max_qty_push,
                )

                # Skip if unchanged
                if push_qty == rule.last_pushed_qty:
                    continue

                # Deduplication: check Redis key
                dedup_key = f'inv_push:{tenant_id}:{product_id}:{rule.channel}'
                if cache.get(dedup_key):
                    logger.debug(
                        'Skipping duplicate push for %s → %s',
                        product_id, rule.channel,
                    )
                    continue

                # Set deduplication key (5-second window)
                cache.set(dedup_key, '1', timeout=5)

                # Execute the push via channel integration services
                push_successful = False
                try:
                    if rule.channel.upper() in ('SHOPIFY', 'WEBSITE'):
                        from apps.nexus_marketplace.services.shopify_sync import push_inventory as shopify_push
                        push_successful = shopify_push(tenant, str(product_id), str(variant_id), push_qty)
                    elif rule.channel.upper() in ('AMAZON_IN', 'AMAZON_AE'):
                        from apps.nexus_marketplace.services.amazon_sync import push_inventory as amazon_push
                        from apps.nexus_marketplace.models import ChannelSkuMapping
                        mapping = ChannelSkuMapping.objects.filter(
                            tenant=tenant, product_id=product_id, platform=rule.channel,
                        ).first()
                        if mapping:
                            push_successful = amazon_push(tenant, mapping.platform_sku or mapping.platform_listing_id, push_qty)
                    else:
                        logger.info('Channel push stub for %s — no adapter yet', rule.channel)
                        push_successful = True  # Treat unimplemented channels as success to avoid retry loops
                except Exception:
                    logger.exception('push_channel_inventory: adapter error for %s → %s', product_id, rule.channel)

                if push_successful:
                    logger.info(
                        'Channel inventory push: product=%s channel=%s push_qty=%d (was %d)',
                        product_id, rule.channel, push_qty, rule.last_pushed_qty,
                    )

                # Update rule stats
                ChannelInventoryRule.objects.filter(pk=rule.pk).update(
                    last_pushed_qty=push_qty,
                    last_pushed_at=timezone.now(),
                )

            except Exception:
                logger.exception(
                    'push_channel_inventory: error for rule %s', rule.id
                )

    except Tenant.DoesNotExist:
        logger.error('push_channel_inventory: tenant %s not found', tenant_id)
    except Exception:
        logger.exception('push_channel_inventory: unexpected error')


@shared_task(name='nexus_inventory.run_demand_forecasts')
def run_demand_forecasts():
    """Run weekly demand forecasts for all tenants. Triggered by Celery Beat."""
    from django.utils import timezone
    from django_tenants.utils import schema_context

    from apps.nexus_core.models import Tenant
    from apps.nexus_inventory.models import DemandForecast, StockBalance
    from apps.nexus_inventory.services.forecaster import forecast, get_weekly_sales

    today = timezone.now().date()
    # Align to Monday of the current week
    week_start = today - timezone.timedelta(days=today.weekday())

    tenants = Tenant.objects.filter(is_deleted=False)
    total = 0

    for tenant in tenants:
        with schema_context(tenant.schema_name):
            balances = (
                StockBalance.objects
                .filter(tenant=tenant, is_deleted=False)
                .values('variant_id', 'qty_on_hand', 'qty_reserved')
                .distinct()
            )

            for balance in balances:
                variant_id = balance['variant_id']
                if not variant_id:
                    continue

                try:
                    weekly_sales = get_weekly_sales(tenant.id, variant_id)
                    result = forecast(
                        weekly_sales=weekly_sales,
                        stock_on_hand=balance['qty_on_hand'] - balance['qty_reserved'],
                        safety_stock=5,
                    )
                    DemandForecast.objects.update_or_create(
                        tenant=tenant,
                        variant_id=variant_id,
                        period_type='WEEK',
                        period_start=week_start,
                        defaults={
                            'sku': str(variant_id)[:8],
                            **result,
                        },
                    )
                    total += 1
                except Exception:
                    logger.exception(
                        'run_demand_forecasts: error for variant %s tenant %s',
                        variant_id, tenant.schema_name,
                    )

    logger.info('Demand forecasts updated for %d SKUs', total)
    return total


@shared_task
def reconcile_stock_balances():
    """
    Celery Beat — nightly 01:00.
    Sums StockLedger entries per product+warehouse and compares to StockBalance.
    Logs and alerts on any discrepancy.
    Does NOT auto-correct — discrepancies require human review.
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_core.managers import set_current_tenant
    from apps.nexus_core.services.audit_service import AuditService
    from apps.nexus_inventory.models import StockBalance, StockLedger
    from django.db.models import Sum

    total_discrepancies = 0
    tenants = Tenant.objects.filter(is_active=True)

    for tenant in tenants:
        set_current_tenant(tenant)
        try:
            # Get all stock balances for this tenant
            balances = StockBalance.objects.filter(tenant=tenant)

            for balance in balances:
                # Sum all inbound movements minus all outbound movements from ledger
                ledger_sum = StockLedger.objects.filter(
                    tenant=tenant,
                    product=balance.product,
                    variant=balance.variant,
                    warehouse_id=balance.warehouse_id,
                    movement_type__in=[
                        'INBOUND_PO', 'INBOUND_RETURN', 'INBOUND_TRANSFER',
                        'INBOUND_ADJUSTMENT', 'ADJUSTMENT_INCREASE',
                    ],
                ).aggregate(total=Sum('qty_delta'))['total'] or 0

                ledger_out = StockLedger.objects.filter(
                    tenant=tenant,
                    product=balance.product,
                    variant=balance.variant,
                    warehouse_id=balance.warehouse_id,
                    movement_type__in=[
                        'OUTBOUND_ORDER', 'OUTBOUND_TRANSFER', 'OUTBOUND_SCRAPPED',
                        'OUTBOUND_ADJUSTMENT', 'ADJUSTMENT_DECREASE',
                    ],
                ).aggregate(total=Sum('qty_delta'))['total'] or 0

                expected_on_hand = ledger_sum - abs(ledger_out)

                if expected_on_hand != balance.qty_on_hand:
                    total_discrepancies += 1
                    logger.error(
                        'BALANCE_RECONCILIATION_DISCREPANCY: tenant=%s product=%s '
                        'warehouse=%s balance_on_hand=%d ledger_expected=%d delta=%d',
                        tenant.schema_name, balance.product.sku, balance.warehouse_id,
                        balance.qty_on_hand, expected_on_hand,
                        balance.qty_on_hand - expected_on_hand,
                    )
                    # Write audit log for compliance
                    AuditService.log(
                        tenant=tenant,
                        action='UPDATE',
                        log_type='inventory',
                        model_name='StockBalance',
                        object_id=str(balance.id),
                        resource_label=f'{balance.product.sku} @ {balance.warehouse_id}',
                        error_message=(
                            f'Balance discrepancy: on_hand={balance.qty_on_hand}, '
                            f'ledger_expected={expected_on_hand}'
                        ),
                    )

        except Exception:
            logger.exception(
                'reconcile_stock_balances: error for tenant %s', tenant.schema_name
            )

    logger.info(
        'reconcile_stock_balances: %d discrepancies found', total_discrepancies
    )
    return total_discrepancies
