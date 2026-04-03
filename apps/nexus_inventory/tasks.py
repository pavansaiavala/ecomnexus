import logging

from celery import shared_task

logger = logging.getLogger(__name__)


@shared_task
def check_platform_thresholds():
    """
    Runs every 4 hours via Celery Beat.
    Checks all PlatformInventory records against their configured thresholds.
    Creates inventory alerts for items below reorder_point.
    Full replenishment logic implemented in Batch 5 (nexus_marketplace).
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_inventory.models import PlatformInventory

    logger.info("check_platform_thresholds: starting scan")
    alert_count = 0

    tenants = Tenant.objects.filter(is_active=True)
    for tenant in tenants:
        try:
            low_stock = PlatformInventory.objects.all_tenants().filter(
                tenant=tenant,
            )
            # For now: log alerts. Full ticket creation in Batch 5.
            for item in low_stock.iterator(chunk_size=100):
                if item.reorder_point and item.confirmed_qty <= item.reorder_point:
                    logger.warning(
                        "Low stock alert: tenant=%s product=%s platform=%s qty=%d reorder_at=%d",
                        tenant.schema_name,
                        item.product_id,
                        item.platform,
                        item.confirmed_qty,
                        item.reorder_point,
                    )
                    alert_count += 1
        except Exception as e:
            logger.error(
                "check_platform_thresholds error for tenant %s: %s",
                tenant.schema_name, e,
            )

    logger.info("check_platform_thresholds: %d alerts found", alert_count)
    return alert_count
