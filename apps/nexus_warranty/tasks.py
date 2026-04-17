import logging
from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def create_warranty_record(self, order_id: str, tenant_id: str):
    """
    Called by on_order_delivered when WARRANTY plugin is active.
    For each order line item with warranty_months > 0 on the product,
    create a WarrantyRecord.
    """
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_orders.models import Order
        from apps.nexus_warranty.models import WarrantyRecord

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        order = Order.objects.get(id=order_id, tenant=tenant)
        if not order.delivered_at:
            order.refresh_from_db()

        start_date  = (order.delivered_at or timezone.now()).date()
        created_count = 0

        for line in order.line_items.filter(is_deleted=False):
            product = getattr(line, 'product', None)
            if not product:
                continue
            warranty_months = getattr(product, 'warranty_months', 0) or 0
            if warranty_months <= 0:
                continue

            # Idempotent check
            if WarrantyRecord.objects.filter(
                tenant=tenant, order_line_item_id=line.id
            ).exists():
                continue

            from datetime import date
            from dateutil.relativedelta import relativedelta
            expiry = start_date + relativedelta(months=warranty_months)

            WarrantyRecord.objects.create(
                tenant=tenant,
                order_line_item_id=line.id,
                customer=order.customer,
                product=product,
                serial_number=getattr(line, 'serial_number', ''),
                warranty_months=warranty_months,
                start_date=start_date,
                expiry_date=expiry,
                is_active=True,
            )
            created_count += 1

        logger.info('Created %d warranty records for order %s', created_count, order_id)

    except Exception as exc:
        logger.exception('create_warranty_record failed for order %s', order_id)
        raise self.retry(exc=exc, countdown=120)


@shared_task
def check_expiry_alerts():
    """
    Celery Beat — daily at 07:00.
    Finds ExpiryBatch records expiring within 30 days.
    Publishes inventory_alert event for each batch.
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_core.managers import set_current_tenant
    from apps.nexus_core.services.event_bus import EventBus
    from apps.nexus_warranty.models import ExpiryBatch
    from datetime import timedelta

    alert_window = timezone.now().date() + timedelta(days=30)

    for tenant in Tenant.objects.filter(is_active=True):
        set_current_tenant(tenant)
        expiring = ExpiryBatch.objects.filter(
            tenant=tenant, expiry_date__lte=alert_window,
            quantity_remaining__gt=0, is_deleted=False,
        )
        for batch in expiring:
            days_until = (batch.expiry_date - timezone.now().date()).days
            EventBus.publish(
                tenant=tenant,
                event_type='inventory.expiry_alert',
                entity_type='ExpiryBatch',
                entity_id=str(batch.id),
                payload={
                    'product_id':  str(batch.product_id),
                    'batch_number': batch.batch_number,
                    'expiry_date': batch.expiry_date.isoformat(),
                    'days_until_expiry': days_until,
                    'quantity_remaining': batch.quantity_remaining,
                    'location': batch.location,
                },
            )
        if expiring.exists():
            logger.info('check_expiry_alerts: %d batches expiring within 30d for tenant %s',
                        expiring.count(), tenant.id)
