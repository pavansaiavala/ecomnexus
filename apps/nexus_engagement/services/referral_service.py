"""
ReferralService — apply and reward referral codes.
Called from OrderFactory when order payload contains 'referral_code'.
"""
import logging
logger = logging.getLogger(__name__)


class ReferralService:

    REFERRER_REWARD_PAISE = 5000   # ₹50 default reward
    REFEREE_DISCOUNT_PAISE = 5000  # ₹50 default discount

    @classmethod
    def apply_referral(cls, tenant, order, referral_code: str) -> int:
        """
        Validates and applies a referral code to an order.
        Returns discount_paise to deduct (0 if invalid).
        Does NOT create LoyaltyTransaction here — that happens on order DELIVER.
        """
        from apps.nexus_engagement.models import ReferralCode
        try:
            code_obj = ReferralCode.objects.filter(
                tenant=tenant, code=referral_code.upper(), is_deleted=False,
            ).first()
            if not code_obj:
                return 0
            if code_obj.customer == order.customer:
                logger.debug('Self-referral rejected for customer %s', order.customer.id)
                return 0
            return cls.REFEREE_DISCOUNT_PAISE
        except Exception:
            return 0

    @classmethod
    def reward_referrer(cls, tenant, order, referral_code: str) -> None:
        """
        Called when a referred order is delivered.
        Gives referrer loyalty bonus points.
        """
        from apps.nexus_engagement.models import ReferralCode, LoyaltyTransaction, CustomerLoyalty, LoyaltyProgram
        from django.db import transaction as db_transaction
        try:
            code_obj = ReferralCode.objects.filter(tenant=tenant, code=referral_code.upper()).first()
            if not code_obj:
                return
            program = LoyaltyProgram.objects.filter(tenant=tenant, is_active=True).first()
            if not program:
                return
            # Reward points = REFERRER_REWARD_PAISE / redemption_rate
            reward_points = cls.REFERRER_REWARD_PAISE // max(program.redemption_rate_paise_per_point, 1)
            with db_transaction.atomic():
                LoyaltyTransaction.objects.create(
                    tenant=tenant, customer=code_obj.customer,
                    points=reward_points, type='BONUS',
                    reference=f'referral_order_{order.id}',
                )
                loyalty, _ = CustomerLoyalty.objects.get_or_create(
                    tenant=tenant, customer=code_obj.customer,
                    defaults={'program': program, 'points_balance': 0, 'lifetime_points': 0},
                )
                loyalty.points_balance  += reward_points
                loyalty.lifetime_points += reward_points
                loyalty.save(update_fields=['points_balance', 'lifetime_points', 'updated_at'])
                ReferralCode.objects.filter(pk=code_obj.pk).update(
                    uses_count=code_obj.uses_count + 1,
                    total_reward_paise_given=code_obj.total_reward_paise_given + cls.REFERRER_REWARD_PAISE,
                )
        except Exception:
            logger.exception('reward_referrer failed for code %s', referral_code)
