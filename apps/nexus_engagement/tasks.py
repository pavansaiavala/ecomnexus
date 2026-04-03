"""
Celery tasks for engagement automation.
- Abandoned cart recovery flow
- Win-back campaigns for inactive customers
- Loyalty point expiry
- Campaign sending
"""

import logging

from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def process_abandoned_carts(self, tenant_id: str):
    """
    Find carts abandoned > 1 hour ago, trigger CART_ABANDONED automation flow.
    Runs via Celery Beat every 30 minutes.
    """
    try:
        from apps.nexus_core.models import Tenant
        from apps.nexus_engagement.models import AutomationFlow

        tenant = Tenant.objects.get(id=tenant_id)

        flow = AutomationFlow.objects.all_tenants().filter(
            tenant=tenant, trigger_event='CART_ABANDONED', is_active=True,
        ).first()

        if not flow:
            return

        # Cart abandonment detection would query nexus_orders.CheckoutSession
        # For now, log the trigger
        logger.info("Processing abandoned carts for tenant %s", tenant.name)

        flow.total_triggered += 1
        flow.save(update_fields=['total_triggered', 'updated_at'])

    except Exception as exc:
        logger.exception("Abandoned cart processing failed: %s", tenant_id)
        raise self.retry(exc=exc, countdown=120)


@shared_task(bind=True, max_retries=3)
def send_campaign(self, campaign_id: str):
    """Send a scheduled campaign to its target segment."""
    try:
        from apps.nexus_engagement.models import Campaign

        campaign = Campaign.objects.all_tenants().get(id=campaign_id)

        if campaign.status != 'SCHEDULED':
            logger.warning("Campaign %s not in SCHEDULED state, skipping", campaign_id)
            return

        campaign.status = 'SENDING'
        campaign.save(update_fields=['status', 'updated_at'])

        # Actual sending logic would:
        # 1. Query target segment members
        # 2. Render message template per customer
        # 3. Dispatch via nexus_notifications
        # 4. Track delivery/open/click events

        campaign.status = 'SENT'
        campaign.sent_at = timezone.now()
        campaign.save(update_fields=['status', 'sent_at', 'updated_at'])

        logger.info("Campaign %s sent: %s", campaign.name, campaign_id)

    except Exception as exc:
        logger.exception("Campaign send failed: %s", campaign_id)
        raise self.retry(exc=exc, countdown=120)


@shared_task(bind=True, max_retries=3)
def expire_loyalty_points(self, tenant_id: str, expiry_days: int = 365):
    """
    Expire loyalty points older than expiry_days.
    Runs via Celery Beat daily.
    """
    try:
        from datetime import timedelta

        from apps.nexus_core.models import Tenant
        from apps.nexus_engagement.models import CustomerLoyalty, LoyaltyTransaction

        tenant = Tenant.objects.get(id=tenant_id)
        cutoff = timezone.now() - timedelta(days=expiry_days)

        # Find EARN transactions older than cutoff that haven't been expired
        old_earns = LoyaltyTransaction.objects.all_tenants().filter(
            tenant=tenant, type='EARN', created_at__lt=cutoff,
        )

        expired_count = 0
        for txn in old_earns:
            # Check if already expired
            already_expired = LoyaltyTransaction.objects.all_tenants().filter(
                tenant=tenant, customer=txn.customer, type='EXPIRE',
                reference=f'expire_txn_{txn.id}',
            ).exists()

            if already_expired:
                continue

            LoyaltyTransaction.objects.create(
                tenant=tenant, customer=txn.customer,
                points=txn.points, type='EXPIRE',
                reference=f'expire_txn_{txn.id}',
            )

            # Update balance
            loyalty = CustomerLoyalty.objects.all_tenants().filter(
                tenant=tenant, customer=txn.customer,
            ).first()
            if loyalty:
                loyalty.points_balance = max(0, loyalty.points_balance - txn.points)
                loyalty.save(update_fields=['points_balance', 'updated_at'])

            expired_count += 1

        logger.info("Expired %d loyalty transactions for tenant %s", expired_count, tenant.name)

    except Exception as exc:
        logger.exception("Loyalty expiry failed: %s", tenant_id)
        raise self.retry(exc=exc, countdown=300)


@shared_task(bind=True, max_retries=3)
def run_automation_step(self, tenant_id: str, flow_id: str,
                        customer_id: str, step_index: int):
    """Execute a single step of an automation flow for a customer."""
    try:
        from apps.nexus_core.models import Tenant
        from apps.nexus_engagement.models import AutomationFlow

        tenant = Tenant.objects.get(id=tenant_id)
        flow = AutomationFlow.objects.all_tenants().get(id=flow_id, tenant=tenant)

        steps = flow.steps_json
        if step_index >= len(steps):
            flow.total_completed += 1
            flow.save(update_fields=['total_completed', 'updated_at'])
            return

        step = steps[step_index]
        # step format: {delay_hours, action, channel, template_id}

        logger.info(
            "Running flow %s step %d for customer %s: action=%s channel=%s",
            flow.name, step_index, customer_id,
            step.get('action'), step.get('channel'),
        )

        # Dispatch notification via nexus_notifications
        # Then schedule next step if exists
        next_step = step_index + 1
        if next_step < len(steps):
            delay_hours = steps[next_step].get('delay_hours', 0)
            run_automation_step.apply_async(
                args=[tenant_id, flow_id, customer_id, next_step],
                countdown=delay_hours * 3600,
            )

    except Exception as exc:
        logger.exception("Automation step failed: flow=%s step=%d", flow_id, step_index)
        raise self.retry(exc=exc, countdown=60)
