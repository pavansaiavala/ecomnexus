import logging
from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def book_delivery_slot(self, slot_id: str, tenant_id: str, order_id: str):
    """
    Atomically book one slot for an order.
    Uses SELECT FOR UPDATE to prevent over-booking.
    """
    from apps.nexus_core.managers import set_current_tenant
    from apps.nexus_core.models import Tenant
    from apps.nexus_fast_commerce.models import DeliverySlot
    from django.db import transaction

    try:
        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        with transaction.atomic():
            slot = DeliverySlot.objects.select_for_update().get(id=slot_id, tenant=tenant)
            if slot.is_full:
                logger.warning('Slot %s is full — cannot book for order %s', slot_id, order_id)
                return {'success': False, 'reason': 'slot_full'}
            if not slot.is_active:
                return {'success': False, 'reason': 'slot_inactive'}
            slot.booked_count += 1
            slot.save(update_fields=['booked_count', 'updated_at'])

        logger.info('Slot %s booked for order %s (%d/%d)',
                    slot_id, order_id, slot.booked_count, slot.max_orders)
        return {'success': True, 'booked_count': slot.booked_count}

    except DeliverySlot.DoesNotExist:
        logger.error('Slot %s not found', slot_id)
        return {'success': False, 'reason': 'slot_not_found'}
    except Exception as exc:
        logger.exception('book_delivery_slot failed: %s', slot_id)
        raise self.retry(exc=exc, countdown=10)


@shared_task(bind=True, max_retries=3)
def release_delivery_slot(self, slot_id: str, tenant_id: str):
    """Release a booked slot when an order is cancelled."""
    from apps.nexus_core.managers import set_current_tenant
    from apps.nexus_core.models import Tenant
    from apps.nexus_fast_commerce.models import DeliverySlot
    from django.db import transaction

    try:
        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        with transaction.atomic():
            slot = DeliverySlot.objects.select_for_update().get(id=slot_id, tenant=tenant)
            slot.booked_count = max(0, slot.booked_count - 1)
            slot.save(update_fields=['booked_count', 'updated_at'])

        logger.info('Slot %s released (now %d/%d)', slot_id, slot.booked_count, slot.max_orders)
    except Exception as exc:
        logger.exception('release_delivery_slot failed: %s', slot_id)
        raise self.retry(exc=exc, countdown=10)
