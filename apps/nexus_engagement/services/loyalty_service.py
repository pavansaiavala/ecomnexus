"""
LoyaltyService — earn, redeem, and void loyalty points.

Earn on order DELIVERED:
  points = floor(order.grand_total_paise / (100 * 100) * program.points_per_100_rupees)
  Creates EARN LoyaltyTransaction + updates CustomerLoyalty.points_balance
  Sets expires_at = now + program.expiry_months (ENG-005)

Redeem on checkout (called from OrderCreateSerializer, ENG-025):
  Validates redeem_points <= balance AND >= program.min_redemption
  Computes discount_paise = redeem_points × program.redemption_rate_paise_per_point
  Creates REDEEM LoyaltyTransaction + decrements balance

Void on order CANCELLED:
  Reverses any EARN transactions from that order_id
"""
import logging
from django.db import transaction
from django.utils import timezone

logger = logging.getLogger(__name__)


class LoyaltyService:

    @classmethod
    @transaction.atomic
    def earn_points(cls, tenant, customer, order) -> int:
        """
        Earn loyalty points for a delivered order.
        Idempotent: skips if EARN transaction already exists for this order_id.
        Returns points earned (0 if already processed).
        ENG-005: sets expires_at = now + program.expiry_months on EARN transactions.
        """
        from apps.nexus_engagement.models import CustomerLoyalty, LoyaltyProgram, LoyaltyTransaction
        program = LoyaltyProgram.objects.filter(tenant=tenant, is_active=True).first()
        if not program:
            return 0

        # Idempotency check
        if LoyaltyTransaction.objects.filter(
            tenant=tenant, customer=customer, type='EARN', order_id=order.id
        ).exists():
            return 0

        order_rupees = order.grand_total_paise / 10000  # paise → ₹100 units
        points = int(order_rupees * program.points_per_100_rupees)
        if points <= 0:
            return 0

        # ENG-005: compute expiry date
        expires_at = None
        if getattr(program, 'expiry_months', 0) and program.expiry_months > 0:
            try:
                from dateutil.relativedelta import relativedelta
                expires_at = timezone.now() + relativedelta(months=program.expiry_months)
            except ImportError:
                from datetime import timedelta
                expires_at = timezone.now() + timedelta(days=program.expiry_months * 30)

        LoyaltyTransaction.objects.create(
            tenant=tenant, customer=customer,
            points=points, type='EARN', order_id=order.id,
            reference=f'Order {order.order_number}',
            expires_at=expires_at,
        )

        loyalty, _ = CustomerLoyalty.objects.get_or_create(
            tenant=tenant, customer=customer,
            defaults={'program': program, 'points_balance': 0, 'lifetime_points': 0},
        )
        loyalty.points_balance  += points
        loyalty.lifetime_points += points

        # Check tier upgrade
        new_tier = cls._compute_tier(program, loyalty.lifetime_points)
        tier_changed = new_tier and new_tier != loyalty.tier
        if tier_changed:
            loyalty.tier = new_tier
            loyalty.tier_achieved_at = timezone.now()

        loyalty.save(update_fields=['points_balance', 'lifetime_points', 'tier', 'tier_achieved_at', 'updated_at'])

        if tier_changed:
            # Trigger LOYALTY_TIER_UP automation
            _trigger_automation(tenant, customer, 'LOYALTY_TIER_UP', {'new_tier': new_tier})

        logger.info('Loyalty: %d points earned for customer %s on order %s',
                    points, customer.id, order.order_number)
        return points

    @classmethod
    @transaction.atomic
    def redeem_points(cls, tenant, customer, points_to_redeem: int, order) -> int:
        """
        ENG-025: Redeem loyalty points at checkout.

        Validates:
          - points_to_redeem <= customer loyalty balance
          - points_to_redeem >= program.min_redemption

        Creates REDEEM LoyaltyTransaction, decrements balance.
        Returns discount_paise applied (0 on failure).
        Raises ValueError on validation failure (caught by serializer).
        """
        from apps.nexus_engagement.models import CustomerLoyalty, LoyaltyProgram, LoyaltyTransaction

        if points_to_redeem <= 0:
            return 0

        program = LoyaltyProgram.objects.filter(tenant=tenant, is_active=True).first()
        if not program:
            raise ValueError('No active loyalty program found for this tenant.')

        min_redemption = getattr(program, 'min_redemption', 100)
        if points_to_redeem < min_redemption:
            raise ValueError(
                f'Minimum redemption is {min_redemption} points; you tried to redeem {points_to_redeem}.'
            )

        loyalty = CustomerLoyalty.objects.filter(tenant=tenant, customer=customer).first()
        current_balance = loyalty.points_balance if loyalty else 0

        if points_to_redeem > current_balance:
            raise ValueError(
                f'Insufficient points: balance={current_balance}, requested={points_to_redeem}.'
            )

        discount_paise = points_to_redeem * program.redemption_rate_paise_per_point

        LoyaltyTransaction.objects.create(
            tenant=tenant, customer=customer,
            points=points_to_redeem, type='REDEEM',
            order_id=order.id if order else None,
            reference=f'Redeem on order {getattr(order, "order_number", "")}',
        )

        loyalty.points_balance = max(0, loyalty.points_balance - points_to_redeem)
        loyalty.save(update_fields=['points_balance', 'updated_at'])

        logger.info(
            'Loyalty: %d points redeemed for customer %s → ₹%.2f discount',
            points_to_redeem, customer.id, discount_paise / 100,
        )
        return discount_paise

    @classmethod
    @transaction.atomic
    def void_points(cls, tenant, customer, order) -> int:
        """Void EARN points for a cancelled order. Creates EXPIRE transaction."""
        from apps.nexus_engagement.models import CustomerLoyalty, LoyaltyTransaction
        earn_txns = LoyaltyTransaction.objects.filter(
            tenant=tenant, customer=customer, type='EARN', order_id=order.id,
        )
        total_voided = 0
        for txn in earn_txns:
            already_voided = LoyaltyTransaction.objects.filter(
                tenant=tenant, customer=customer, type='EXPIRE',
                reference=f'void_order_{order.id}_{txn.id}',
            ).exists()
            if already_voided:
                continue
            LoyaltyTransaction.objects.create(
                tenant=tenant, customer=customer,
                points=txn.points, type='EXPIRE',
                reference=f'void_order_{order.id}_{txn.id}',
            )
            total_voided += txn.points

        if total_voided > 0:
            loyalty = CustomerLoyalty.objects.filter(tenant=tenant, customer=customer).first()
            if loyalty:
                loyalty.points_balance = max(0, loyalty.points_balance - total_voided)
                loyalty.save(update_fields=['points_balance', 'updated_at'])

        return total_voided

    @staticmethod
    def _compute_tier(program, lifetime_points: int) -> str:
        """Return tier name based on lifetime_points and program.tiers_json."""
        tiers = sorted(
            (t for t in (program.tiers_json or []) if t.get('min_points') is not None),
            key=lambda t: t['min_points'], reverse=True,
        )
        for tier in tiers:
            if lifetime_points >= tier['min_points']:
                return tier.get('name', '')
        return ''


def _trigger_automation(tenant, customer, trigger_event: str, context: dict):
    """Fire AutomationFlow step 0 for a trigger event (non-critical — wrapped in try/except)."""
    try:
        from apps.nexus_engagement.models import AutomationFlow
        from apps.nexus_engagement.tasks import run_automation_step
        flow = AutomationFlow.objects.filter(
            tenant=tenant, trigger_event=trigger_event, is_active=True,
        ).first()
        if flow:
            run_automation_step.delay(
                str(tenant.id), str(flow.id), str(customer.id), 0
            )
    except Exception:
        pass
