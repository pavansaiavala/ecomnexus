"""
WarrantyService — business logic for warranty creation, claims, and FEFO expiry.
Extracted from tasks.py so it can be unit tested without Celery.
"""
import logging
from datetime import date
from dateutil.relativedelta import relativedelta

logger = logging.getLogger(__name__)


class WarrantyService:

    @classmethod
    def create_for_order(cls, tenant, order) -> list:
        """
        Create WarrantyRecord for each delivered order line with warranty_months > 0.
        Idempotent: skips lines that already have a record.
        Returns list of created WarrantyRecord PKs.
        """
        from apps.nexus_warranty.models import WarrantyRecord
        from django.utils import timezone

        start_date  = (order.delivered_at or timezone.now()).date()
        created_ids = []

        for line in order.line_items.filter(is_deleted=False):
            product = getattr(line, 'product', None)
            if not product:
                continue

            warranty_months = getattr(product, 'warranty_months', 0) or 0
            if warranty_months <= 0:
                continue

            # Idempotency
            if WarrantyRecord.objects.filter(tenant=tenant, order_line_item_id=line.id).exists():
                continue

            expiry = start_date + relativedelta(months=warranty_months)
            record = WarrantyRecord.objects.create(
                tenant=tenant,
                order_line_item_id=line.id,
                customer=order.customer,
                product=product,
                serial_number=getattr(line, 'serial_number', '') or '',
                warranty_months=warranty_months,
                start_date=start_date,
                expiry_date=expiry,
                is_active=True,
            )
            created_ids.append(str(record.id))

        logger.info('WarrantyService: %d records created for order %s', len(created_ids), order.id)
        return created_ids

    @classmethod
    def get_expiring_batches(cls, tenant, within_days: int = 30):
        """
        Return ExpiryBatch records expiring within `within_days`.
        Used by check_expiry_alerts task and expiry dashboard.
        """
        from apps.nexus_warranty.models import ExpiryBatch
        from django.utils import timezone
        from datetime import timedelta

        alert_window = timezone.now().date() + timedelta(days=within_days)
        return ExpiryBatch.objects.filter(
            tenant=tenant,
            expiry_date__lte=alert_window,
            quantity_remaining__gt=0,
            is_deleted=False,
        ).select_related('product').order_by('expiry_date')

    @classmethod
    def process_claim(cls, tenant, claim, resolution: str, notes: str = '') -> bool:
        """
        Resolve a warranty claim.
        resolution: 'APPROVED' | 'REJECTED' | 'RESOLVED'
        """
        from apps.nexus_warranty.models import WarrantyClaim

        if claim.status not in ('OPEN', 'IN_REVIEW', 'APPROVED'):
            logger.warning('Cannot process claim %s in status %s', claim.id, claim.status)
            return False

        claim.status           = resolution
        claim.resolution_notes = notes
        claim.save(update_fields=['status', 'resolution_notes', 'updated_at'])

        if resolution == 'RESOLVED':
            claim.warranty.claim_count += 1
            claim.warranty.save(update_fields=['claim_count', 'updated_at'])

        return True
