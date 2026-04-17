import logging
from datetime import timedelta

from celery import shared_task
from django.db.models import Sum
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def update_customer_rfm(self, customer_id: str, tenant_id: str):
    """
    Recalculates RFM (Recency, Frequency, Monetary) score for a customer.

    RFM scoring:
    - Recency: days since last order (lower = better)
    - Frequency: number of delivered orders in last 365 days
    - Monetary: total spend in last 365 days (paise)

    Segments:
    - CHAMPION: R<=7 days, F>=10, M>=500000 (>=Rs5000)
    - LOYAL: R<=30, F>=5, M>=200000
    - AT_RISK: last order 31-90 days ago
    - LOST: no order in 91+ days
    - NEW: default for everyone else
    """
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_customers.models import Customer

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        customer = Customer.objects.get(id=customer_id)
        now = timezone.now()
        one_year_ago = now - timedelta(days=365)

        # Get delivered orders in the last year
        from apps.nexus_orders.models import Order, OrderStatus
        delivered_orders = Order.objects.filter(
            customer=customer,
            status=OrderStatus.DELIVERED,
            delivered_at__gte=one_year_ago,
        )

        frequency = delivered_orders.count()
        monetary_paise = delivered_orders.aggregate(
            total=Sum('grand_total_paise')
        )['total'] or 0

        # Recency
        last_order = delivered_orders.order_by('-delivered_at').first()
        if last_order and last_order.delivered_at:
            recency_days = (now - last_order.delivered_at).days
        else:
            recency_days = 9999

        # Update lifetime value
        lifetime_total = Order.objects.filter(
            customer=customer,
            status=OrderStatus.DELIVERED,
        ).aggregate(total=Sum('grand_total_paise'))['total'] or 0
        customer.lifetime_value = lifetime_total

        if last_order and last_order.delivered_at:
            customer.last_order_at = last_order.delivered_at

        # Determine RFM segment
        if recency_days <= 7 and frequency >= 10 and monetary_paise >= 500000:
            segment = 'CHAMPION'
        elif recency_days <= 30 and frequency >= 5 and monetary_paise >= 200000:
            segment = 'LOYAL'
        elif recency_days <= 30 and frequency >= 2:
            segment = 'POTENTIAL'
        elif 31 <= recency_days <= 90 and frequency >= 2:
            segment = 'AT_RISK'
        elif recency_days > 90 and frequency > 0:
            segment = 'LOST'
        elif frequency == 1 and recency_days <= 30:
            segment = 'NEW'
        else:
            segment = 'NEW'

        # RFM composite score 0-100
        r_score = max(0, 100 - (recency_days * 2))
        f_score = min(frequency * 5, 30)
        m_score = min(monetary_paise // 10000, 30)
        rfm_score = min(int(r_score * 0.4 + f_score + m_score), 100)

        customer.rfm_score = rfm_score
        customer.rfm_segment = segment
        customer.save(update_fields=[
            'rfm_score', 'rfm_segment', 'lifetime_value',
            'last_order_at', 'updated_at'
        ])

        logger.info(
            "Customer %s: RFM updated — score=%d, segment=%s, R=%dd, F=%d, M=%d",
            customer_id, rfm_score, segment, recency_days, frequency, monetary_paise // 100,
        )

    except Exception as exc:
        logger.exception("Error in update_customer_rfm for %s: %s", customer_id, exc)
        raise self.retry(exc=exc, countdown=120)


@shared_task
def recompute_all_rfm_scores():
    """
    Celery Beat task — runs nightly at 2am.
    Queues update_customer_rfm for all active customers.
    """
    from apps.nexus_customers.models import Customer

    customers = Customer.objects.all_tenants().filter(is_deleted=False)
    count = 0
    for customer in customers.iterator(chunk_size=500):
        update_customer_rfm.delay(
            str(customer.id), str(customer.tenant_id)
        )
        count += 1

    logger.info("Queued RFM recompute for %d customers", count)
    return count


@shared_task
def recompute_all_segments():
    """
    Celery Beat — nightly at 02:15.
    Recomputes member counts for all active CustomerSegments.
    """
    from apps.nexus_customers.models import CustomerSegment
    from apps.nexus_customers.services.segment_evaluator import SegmentEvaluator
    total = updated = 0
    for segment in CustomerSegment.objects.all_tenants().filter(is_deleted=False).iterator(chunk_size=100):
        count = SegmentEvaluator.compute_segment(segment)
        updated += 1
        total += count
    logger.info('recompute_all_segments: %d segments updated, %d total members', updated, total)
    return updated
