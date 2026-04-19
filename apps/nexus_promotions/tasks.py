"""
nexus_promotions/tasks.py
Celery beat tasks for coupon/promotion lifecycle management.
"""

import logging

from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def expire_coupons(self):
    """
    Celery Beat task — deactivate coupons whose valid_until has passed.
    Runs hourly. Idempotent — re-running has no effect.
    """
    try:
        from apps.nexus_promotions.models import Coupon

        now = timezone.now()

        expired_qs = Coupon.objects.filter(
            valid_until__lt=now,
            is_active=True,
            is_deleted=False,
        )
        count = expired_qs.count()
        if count:
            expired_qs.update(is_active=False)
            logger.info('expire_coupons: deactivated %d expired coupon(s).', count)
        else:
            logger.debug('expire_coupons: no expired coupons found.')

        return {'expired': count}

    except Exception as exc:
        logger.exception('expire_coupons task failed: %s', exc)
        raise self.retry(exc=exc, countdown=300)
