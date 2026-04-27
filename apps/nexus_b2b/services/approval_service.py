"""
ApprovalService — B2B order approval matrix.

Thresholds from TenantSettings:
  b2b_auto_approve_paise (default: 500_000 = ₹5,000)
  b2b_sales_manager_threshold_paise (default: 2_500_000 = ₹25,000)
  b2b_super_admin_threshold_paise (default: 10_000_000 = ₹100,000)

Per MOD-04 Section 3.2:
  < auto_threshold         → auto-approve
  auto..sales_threshold    → require SALES_MANAGER
  sales..admin_threshold   → require SUPER_ADMIN
  > admin_threshold OR exceeds credit limit → require SUPER_ADMIN
"""
import logging
from django.utils import timezone
logger = logging.getLogger(__name__)


class ApprovalService:

    @classmethod
    def evaluate(cls, order) -> str:
        """
        Returns 'AUTO_APPROVED', 'REQUIRE_SALES_MANAGER', or 'REQUIRE_SUPER_ADMIN'.
        """
        from apps.nexus_core.models import TenantSettings
        from apps.nexus_b2b.models import B2BAccount

        auto_threshold    = int(TenantSettings.get(order.tenant, 'b2b_auto_approve_paise', 500_000))
        sales_threshold   = int(TenantSettings.get(order.tenant, 'b2b_sales_manager_threshold_paise', 2_500_000))
        admin_threshold   = int(TenantSettings.get(order.tenant, 'b2b_super_admin_threshold_paise', 10_000_000))
        val = order.grand_total_paise

        # Check credit limit
        b2b_account = B2BAccount.objects.filter(tenant=order.tenant, orders__id=order.id).first()
        if b2b_account:
            projected = b2b_account.outstanding_paise + val
            if projected > b2b_account.credit_limit_paise:
                return 'REQUIRE_SUPER_ADMIN'

        if val <= auto_threshold:
            return 'AUTO_APPROVED'
        elif val <= sales_threshold:
            return 'REQUIRE_SALES_MANAGER'
        else:
            return 'REQUIRE_SUPER_ADMIN'

    @classmethod
    def create_approval_request(cls, order) -> 'B2BApprovalRecord | None':
        """
        Creates a B2BApprovalRecord if required, or auto-approves.
        Returns the record (or None if auto-approved).
        """
        from apps.nexus_b2b.models import B2BAccount, B2BApprovalRecord

        verdict = cls.evaluate(order)
        if verdict == 'AUTO_APPROVED':
            order.b2b_approval_status = 'APPROVED'
            order.save(update_fields=['b2b_approval_status', 'updated_at'])
            return None

        required_role = 'SALES_MANAGER' if verdict == 'REQUIRE_SALES_MANAGER' else 'SUPER_ADMIN'
        b2b_account = B2BAccount.objects.filter(tenant=order.tenant, orders__id=order.id).first()
        record = B2BApprovalRecord.objects.create(
            tenant=order.tenant,
            order=order,
            b2b_account=b2b_account,
            required_role=required_role,
            decision='PENDING',
            order_value_paise=order.grand_total_paise,
        )
        order.b2b_approval_status = 'PENDING'
        order.save(update_fields=['b2b_approval_status', 'updated_at'])
        return record

    @classmethod
    def approve(cls, record, decided_by) -> None:
        """Manager/Admin approves a pending B2B order."""
        from django.db.models import F
        from apps.nexus_orders.models import OrderStatus
        record.decision  = 'APPROVED'
        record.decided_by = decided_by
        record.decided_at = timezone.now()
        record.save(update_fields=['decision', 'decided_by', 'decided_at', 'updated_at'])
        record.order.b2b_approval_status = 'APPROVED'
        record.order.b2b_approved_by = decided_by
        record.order.save(update_fields=['b2b_approval_status', 'b2b_approved_by', 'updated_at'])

        # Debit the B2B credit ledger so credit limit is correctly tracked
        if record.b2b_account and record.order.grand_total_paise:
            try:
                from apps.nexus_b2b.models import B2BCreditLedger
                account = record.b2b_account
                balance_after = account.credit_limit_paise - account.outstanding_paise - record.order.grand_total_paise
                B2BCreditLedger.objects.create(
                    tenant=record.order.tenant,
                    b2b_account=account,
                    entry_type='SALE_DEBIT',
                    amount_paise=record.order.grand_total_paise,
                    balance_after_paise=balance_after,
                    reference_type='ORDER',
                    reference_id=str(record.order.id),
                    notes=f'Order {record.order.order_number} approved',
                )
                account.outstanding_paise = F('outstanding_paise') + record.order.grand_total_paise
                account.save(update_fields=['outstanding_paise'])
            except Exception:
                logger.exception('B2B credit ledger debit failed for order %s', record.order.id)

        # Proceed to confirm
        if record.order.status == 'PENDING_PAYMENT':
            record.order.transition_to(
                OrderStatus.CONFIRMED, changed_by=decided_by,
                automation_trigger='b2b_approval',
            )

    @classmethod
    def reject(cls, record, decided_by, reason: str) -> None:
        """Manager/Admin rejects a pending B2B order."""
        from apps.nexus_orders.models import OrderStatus
        record.decision = 'REJECTED'
        record.decided_by = decided_by
        record.decided_at = timezone.now()
        record.rejection_reason = reason
        record.save(update_fields=['decision', 'decided_by', 'decided_at', 'rejection_reason', 'updated_at'])
        record.order.b2b_approval_status = 'REJECTED'
        record.order.save(update_fields=['b2b_approval_status', 'updated_at'])
        record.order.transition_to(
            OrderStatus.CANCELLED, changed_by=decided_by, reason=f'B2B approval rejected: {reason}',
        )
