"""
CreditService — atomic credit limit enforcement for B2B orders.

Uses SELECT FOR UPDATE to prevent concurrent over-limit orders.
All outstanding_paise changes MUST go through CreditService.
Direct writes to B2BAccount.outstanding_paise are forbidden.

Dual-write pattern (identical to Phase 4 StockService):
- Update B2BAccount.outstanding_paise
- Write immutable B2BCreditLedger entry
Both in one transaction.atomic().
"""
import logging
from django.db import transaction
logger = logging.getLogger(__name__)


class CreditLimitExceeded(Exception):
    pass


class CreditService:

    @classmethod
    @transaction.atomic
    def reserve_credit(cls, order) -> 'B2BCreditLedger':
        """
        Called when B2B order is confirmed.
        Increments outstanding_paise by order.grand_total_paise.
        Raises CreditLimitExceeded if this would exceed credit_limit.
        Returns the created ledger entry.
        """
        from apps.nexus_b2b.models import B2BAccount, B2BCreditLedger

        b2b_account = B2BAccount.objects.select_for_update().get(
            tenant=order.tenant,
            orders__id=order.id,
        )
        projected_outstanding = b2b_account.outstanding_paise + order.grand_total_paise
        if projected_outstanding > b2b_account.credit_limit_paise:
            raise CreditLimitExceeded(
                f'Order total ₹{order.grand_total_paise/100:.2f} would exceed '
                f'credit limit ₹{b2b_account.credit_limit_paise/100:.2f}. '
                f'Current outstanding: ₹{b2b_account.outstanding_paise/100:.2f}.'
            )
        b2b_account.outstanding_paise = projected_outstanding
        b2b_account.save(update_fields=['outstanding_paise', 'updated_at'])

        return B2BCreditLedger.objects.create(
            tenant=order.tenant,
            b2b_account=b2b_account,
            entry_type='SALE_DEBIT',
            amount_paise=order.grand_total_paise,
            balance_after_paise=projected_outstanding,
            reference_type='ORDER',
            reference_id=str(order.id),
            notes=f'Order {order.order_number} confirmed',
            created_by=order.created_by,
        )

    @classmethod
    @transaction.atomic
    def release_credit(cls, order) -> 'B2BCreditLedger':
        """Called on order cancellation or return. Decrements outstanding_paise."""
        from apps.nexus_b2b.models import B2BAccount, B2BCreditLedger
        b2b_account = B2BAccount.objects.select_for_update().filter(
            tenant=order.tenant
        ).filter(orders__id=order.id).first()
        if not b2b_account:
            logger.warning('release_credit: no B2BAccount for order %s', order.id)
            return None
        new_outstanding = max(0, b2b_account.outstanding_paise - order.grand_total_paise)
        b2b_account.outstanding_paise = new_outstanding
        b2b_account.save(update_fields=['outstanding_paise', 'updated_at'])
        return B2BCreditLedger.objects.create(
            tenant=order.tenant,
            b2b_account=b2b_account,
            entry_type='CREDIT_NOTE',
            amount_paise=-order.grand_total_paise,
            balance_after_paise=new_outstanding,
            reference_type='ORDER',
            reference_id=str(order.id),
        )

    @classmethod
    @transaction.atomic
    def record_payment(cls, b2b_account, amount_paise: int, invoice_id: str = '') -> 'B2BCreditLedger':
        """Called when customer payment is received."""
        from apps.nexus_b2b.models import B2BCreditLedger
        b2b_account_locked = type(b2b_account).objects.select_for_update().get(pk=b2b_account.pk)
        new_outstanding = max(0, b2b_account_locked.outstanding_paise - amount_paise)
        b2b_account_locked.outstanding_paise = new_outstanding
        b2b_account_locked.save(update_fields=['outstanding_paise', 'updated_at'])
        return B2BCreditLedger.objects.create(
            tenant=b2b_account_locked.tenant,
            b2b_account=b2b_account_locked,
            entry_type='PAYMENT_CREDIT',
            amount_paise=-amount_paise,
            balance_after_paise=new_outstanding,
            reference_type='PAYMENT',
            reference_id=invoice_id or 'manual',
        )
