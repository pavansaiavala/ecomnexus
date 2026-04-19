"""
Celery tasks for engagement automation.
- Abandoned cart recovery flow
- Win-back campaigns for inactive customers
- Loyalty point expiry (ENG-005)
- Loyalty tier downgrade review (ENG-004)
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


# ── ENG-005: Points Expiration ──────────────────────────────────────────────

@shared_task(bind=True, max_retries=3)
def expire_loyalty_points(self, tenant_id: str):
    """
    ENG-005: Expire loyalty points whose expires_at <= now.
    For each unexpired EARN transaction past its expires_at:
      - Create an EXPIRE transaction to zero it out
      - Decrement customer.points_balance
      - Emit loyalty.points.expired workflow event
    Runs via Celery Beat daily.
    Idempotent: uses reference='expire_txn_{txn.id}' to skip already-expired.
    """
    try:
        from apps.nexus_core.models import Tenant
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.services.event_bus import EventBus
        from apps.nexus_engagement.models import CustomerLoyalty, LoyaltyTransaction

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
        now = timezone.now()

        # Find EARN transactions whose expires_at has passed and have not been expired yet
        expired_earns = LoyaltyTransaction.objects.filter(
            tenant=tenant,
            type='EARN',
            expires_at__lte=now,
            expires_at__isnull=False,
        ).select_related('customer')

        expired_count = 0
        for txn in expired_earns:
            ref = f'expire_txn_{txn.id}'
            already_expired = LoyaltyTransaction.objects.filter(
                tenant=tenant, customer=txn.customer, type='EXPIRE', reference=ref,
            ).exists()

            if already_expired:
                continue

            LoyaltyTransaction.objects.create(
                tenant=tenant,
                customer=txn.customer,
                points=txn.points,
                type='EXPIRE',
                reference=ref,
            )

            # Update balance
            loyalty = CustomerLoyalty.objects.filter(
                tenant=tenant, customer=txn.customer,
            ).first()
            if loyalty:
                loyalty.points_balance = max(0, loyalty.points_balance - txn.points)
                loyalty.save(update_fields=['points_balance', 'updated_at'])

            # Emit workflow event
            EventBus.publish(
                tenant=tenant,
                event_type='loyalty.points.expired',
                entity_type='CustomerLoyalty',
                entity_id=str(txn.customer_id),
                payload={
                    'customer_id': str(txn.customer_id),
                    'points_expired': txn.points,
                    'original_earn_txn_id': str(txn.id),
                    'expired_at': now.isoformat(),
                },
            )
            expired_count += 1

        logger.info(
            'expire_loyalty_points: expired %d transactions for tenant %s',
            expired_count, tenant_id,
        )

    except Exception as exc:
        logger.exception('expire_loyalty_points failed for tenant %s', tenant_id)
        raise self.retry(exc=exc, countdown=300)


@shared_task
def expire_all_tenant_loyalty_points():
    """Celery Beat wrapper — runs expire_loyalty_points for all active tenants daily."""
    from apps.nexus_core.models import Tenant
    for tenant in Tenant.objects.filter(is_active=True):
        expire_loyalty_points.delay(str(tenant.id))


# ── ENG-004: Tier Downgrade Review ─────────────────────────────────────────

@shared_task(bind=True, max_retries=3)
def review_loyalty_tiers(self, tenant_id: str):
    """
    ENG-004: Daily job to review loyalty tiers and downgrade where necessary.

    For each customer with a CustomerLoyalty record:
      - Sum order grand_total_paise for orders delivered in trailing 12 months
      - Look up their current tier's min_order_value_12m_paise threshold (from tiers_json)
      - If trailing spend is below threshold, downgrade to the next appropriate tier
      - Log LoyaltyTierChange record
      - Send notification
      - Emit loyalty.tier.downgraded workflow event

    tiers_json format:
      [{'name': 'Silver', 'min_points': 100, 'min_order_value_12m_paise': 5000000}, ...]
    """
    try:
        from datetime import timedelta
        from django.db.models import Sum

        from apps.nexus_core.models import Tenant
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.services.event_bus import EventBus
        from apps.nexus_engagement.models import (
            CustomerLoyalty, LoyaltyProgram, LoyaltyTierChange,
        )

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        program = LoyaltyProgram.objects.filter(tenant=tenant, is_active=True).first()
        if not program:
            return

        tiers = sorted(
            [t for t in (program.tiers_json or []) if t.get('min_points') is not None],
            key=lambda t: t['min_points'], reverse=True,
        )
        if not tiers:
            return

        trailing_start = timezone.now() - timedelta(days=365)

        loyalties = CustomerLoyalty.objects.filter(
            tenant=tenant,
            is_deleted=False,
        ).select_related('customer')

        downgraded_count = 0
        for loyalty in loyalties:
            if not loyalty.tier:
                continue  # No tier assigned yet — skip

            # Compute trailing 12-month order spend
            try:
                from apps.nexus_orders.models import Order, OrderStatus
                trailing_spend = Order.objects.filter(
                    tenant=tenant,
                    customer=loyalty.customer,
                    status=OrderStatus.DELIVERED,
                    delivered_at__gte=trailing_start,
                ).aggregate(total=Sum('grand_total_paise'))['total'] or 0
            except Exception:
                trailing_spend = 0

            # Compute correct tier based on trailing spend (use min_order_value_12m_paise)
            correct_tier = ''
            for t in tiers:
                threshold = t.get('min_order_value_12m_paise', 0)
                if trailing_spend >= threshold:
                    correct_tier = t.get('name', '')
                    break

            if correct_tier == loyalty.tier:
                continue  # No change needed

            # Determine if this is actually a downgrade
            old_tier_idx = next(
                (i for i, t in enumerate(tiers) if t.get('name') == loyalty.tier), -1
            )
            new_tier_idx = next(
                (i for i, t in enumerate(tiers) if t.get('name') == correct_tier), len(tiers)
            )
            if new_tier_idx <= old_tier_idx:
                continue  # upgrade — handled by earn_points; skip here

            # Log tier change
            LoyaltyTierChange.objects.create(
                tenant=tenant,
                customer=loyalty.customer,
                from_tier=loyalty.tier,
                to_tier=correct_tier,
                reason='DOWNGRADE',
                trailing_12m_order_value_paise=trailing_spend,
            )

            old_tier = loyalty.tier
            loyalty.tier = correct_tier
            loyalty.tier_achieved_at = timezone.now()
            loyalty.save(update_fields=['tier', 'tier_achieved_at', 'updated_at'])

            # Emit workflow event
            EventBus.publish(
                tenant=tenant,
                event_type='loyalty.tier.downgraded',
                entity_type='CustomerLoyalty',
                entity_id=str(loyalty.id),
                payload={
                    'customer_id': str(loyalty.customer_id),
                    'from_tier': old_tier,
                    'to_tier': correct_tier,
                    'trailing_12m_spend_paise': trailing_spend,
                },
            )

            # Send notification (non-blocking)
            _notify_tier_downgrade(tenant, loyalty.customer, old_tier, correct_tier)

            downgraded_count += 1

        logger.info(
            'review_loyalty_tiers: %d customers downgraded for tenant %s',
            downgraded_count, tenant_id,
        )

    except Exception as exc:
        logger.exception('review_loyalty_tiers failed for tenant %s', tenant_id)
        raise self.retry(exc=exc, countdown=300)


@shared_task
def review_all_tenant_loyalty_tiers():
    """Celery Beat wrapper — runs review_loyalty_tiers for all active tenants daily."""
    from apps.nexus_core.models import Tenant
    for tenant in Tenant.objects.filter(is_active=True):
        review_loyalty_tiers.delay(str(tenant.id))


def _notify_tier_downgrade(tenant, customer, from_tier: str, to_tier: str):
    """Send tier downgrade notification. Non-critical — errors are swallowed."""
    try:
        from apps.nexus_notifications.models import NotificationTemplate
        from apps.nexus_notifications.tasks import send_notification

        template = NotificationTemplate.objects.filter(
            tenant=tenant,
            event_type='LOYALTY_TIER_DOWNGRADED',
            is_active=True,
        ).first()
        if not template:
            return

        send_notification.delay(
            tenant_id=str(tenant.id),
            template_id=str(template.id),
            recipient_email=getattr(customer, 'email', '') or '',
            recipient_phone=getattr(customer, 'phone', '') or '',
            context={
                'customer_name': getattr(customer, 'name', ''),
                'from_tier': from_tier,
                'to_tier': to_tier,
            },
        )
    except Exception:
        logger.exception('_notify_tier_downgrade failed for customer %s', customer.id)


# ── Automation Flow Runner ──────────────────────────────────────────────────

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
