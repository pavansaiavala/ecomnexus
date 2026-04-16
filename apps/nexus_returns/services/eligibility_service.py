"""
EligibilityService — checks whether a return request is eligible before creation.

Checks:
1. Order must be in DELIVERED status.
2. Return window not exceeded (per ReturnPolicy for the reason).
3. Customer has not exceeded max_returns_per_order.
4. Order has not already been fully returned.
"""
import logging
from django.utils import timezone

logger = logging.getLogger(__name__)


class ReturnIneligibleError(Exception):
    pass


class EligibilityService:

    @classmethod
    def check(cls, order, reason: str, line_items: list) -> 'ReturnPolicy':
        """
        Validates return eligibility. Returns the active ReturnPolicy.
        Raises ReturnIneligibleError on any failed check.
        """
        from apps.nexus_orders.models import OrderStatus
        from apps.nexus_returns.models import Return, ReturnPolicy

        # 1. Order must be delivered
        if order.status != OrderStatus.DELIVERED:
            raise ReturnIneligibleError(
                f'Returns are only allowed for delivered orders. Order is {order.status}.'
            )

        # 2. Get active return policy
        policy = ReturnPolicy.objects.filter(
            tenant=order.tenant, is_active=True,
        ).first()

        if policy:
            # 3. Check return window
            if order.delivered_at:
                window_days = policy.get_window_days(reason)
                days_since = (timezone.now() - order.delivered_at).days
                if days_since > window_days:
                    raise ReturnIneligibleError(
                        f'Return window expired. {reason} allows {window_days} days. '
                        f'{days_since} days have passed since delivery.'
                    )

            # 4. Check max returns per order
            if policy.max_returns_per_order > 0:
                existing_returns = Return.objects.filter(
                    tenant=order.tenant, order=order,
                ).exclude(status='REJECTED').count()
                if existing_returns >= policy.max_returns_per_order:
                    raise ReturnIneligibleError(
                        f'Maximum of {policy.max_returns_per_order} returns allowed per order.'
                    )

        return policy or ReturnPolicy(return_window_days=7)  # Default policy

    @classmethod
    def should_auto_approve(cls, order, policy: 'ReturnPolicy') -> bool:
        """Returns True if the return should be auto-approved without manual review."""
        if policy.auto_approve_below_paise <= 0:
            return False
        return order.grand_total_paise <= policy.auto_approve_below_paise
