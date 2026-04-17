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
    """Send a scheduled campaign to its target segment via nexus_notifications."""
    try:
        from apps.nexus_engagement.models import Campaign
        from apps.nexus_customers.services.segment_evaluator import SegmentEvaluator
        from apps.nexus_notifications.models import NotificationPreference, NotificationTemplate
        from apps.nexus_notifications.tasks import send_notification

        campaign = Campaign.objects.all_tenants().get(id=campaign_id)
        if campaign.status != 'SCHEDULED':
            logger.warning('Campaign %s not in SCHEDULED state (%s)', campaign_id, campaign.status)
            return

        campaign.status = 'SENDING'
        campaign.save(update_fields=['status', 'updated_at'])

        # Get target customers
        if campaign.target_segment:
            customers = SegmentEvaluator.get_segment_customers(campaign.target_segment)
        else:
            from apps.nexus_customers.models import Customer
            customers = Customer.objects.filter(tenant=campaign.tenant, is_deleted=False)

        # Get or create notification template for this campaign
        template = NotificationTemplate.objects.filter(
            tenant=campaign.tenant,
            event_type=f'CAMPAIGN_{str(campaign.id)[:8]}',
            channel=campaign.channel,
            is_active=True,
        ).first()

        if not template:
            # Auto-create template from campaign
            template = NotificationTemplate.objects.create(
                tenant=campaign.tenant,
                event_type=f'CAMPAIGN_{str(campaign.id)[:8]}',
                channel=campaign.channel,
                subject=campaign.subject or campaign.name,
                body_template=campaign.message_template,
                is_active=True,
            )

        sent_count = 0
        for customer in customers.iterator(chunk_size=100):
            # Check notification preferences
            if not _customer_allows_channel(customer, campaign.tenant, campaign.channel, template.event_type):
                continue

            context = {
                'customer_name':  customer.name,
                'customer_phone': customer.phone,
                'campaign_name':  campaign.name,
            }

            send_notification.delay(
                tenant_id=str(campaign.tenant_id),
                template_id=str(template.id),
                recipient_phone=customer.phone if campaign.channel in ('SMS', 'WHATSAPP') else '',
                recipient_email=customer.email if campaign.channel == 'EMAIL' else '',
                context=context,
            )
            sent_count += 1

        campaign.status     = 'SENT'
        campaign.sent_at    = timezone.now()
        campaign.sent_count = sent_count
        campaign.save(update_fields=['status', 'sent_at', 'sent_count', 'updated_at'])
        logger.info('Campaign %s: sent to %d customers', campaign.name, sent_count)

    except Campaign.DoesNotExist:
        logger.error('Campaign %s not found', campaign_id)
    except Exception as exc:
        logger.exception('send_campaign failed: %s', exc)
        raise self.retry(exc=exc, countdown=120)


def _customer_allows_channel(customer, tenant, channel: str, event_type: str) -> bool:
    """Check NotificationPreference. Default: allow if no preference record exists."""
    from apps.nexus_notifications.models import NotificationPreference
    pref = NotificationPreference.objects.filter(
        tenant=tenant, customer=customer, channel=channel, event_type=event_type,
    ).first()
    return pref.is_enabled if pref else True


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
        from apps.nexus_customers.models import Customer
        from apps.nexus_engagement.models import AutomationFlow
        from apps.nexus_notifications.models import NotificationTemplate
        from apps.nexus_notifications.tasks import send_notification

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
        template_id = step.get('template_id')
        channel = step.get('channel', 'EMAIL')
        if template_id:
            try:
                template = NotificationTemplate.objects.all_tenants().get(
                    id=template_id, tenant=tenant, is_active=True
                )
                customer = Customer.objects.all_tenants().get(id=customer_id, tenant=tenant)
                context = {
                    'customer_name': customer.name,
                    'customer_phone': customer.phone,
                    'customer_email': customer.email,
                    'flow_name': flow.name,
                    'step_index': step_index,
                }
                send_notification.delay(
                    tenant_id=tenant_id,
                    template_id=template_id,
                    recipient_phone=customer.phone if channel in ('SMS', 'WHATSAPP', 'PUSH') else '',
                    recipient_email=customer.email if channel == 'EMAIL' else '',
                    context=context,
                )
                logger.info('Dispatched %s notification for flow step %s:%d', channel, flow_id, step_index)
            except NotificationTemplate.DoesNotExist:
                logger.warning('Template %s not found or inactive for flow %s', template_id, flow_id)
            except Customer.DoesNotExist:
                logger.warning('Customer %s not found for flow %s', customer_id, flow_id)

        # Schedule next step if exists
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


@shared_task
def expire_all_tenant_loyalty_points():
    """Celery Beat wrapper — runs expire_loyalty_points for all tenants."""
    from apps.nexus_core.models import Tenant
    for tenant in Tenant.objects.filter(is_active=True):
        expire_loyalty_points.delay(str(tenant.id))
