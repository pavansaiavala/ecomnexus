from django.utils import timezone
from django.db import transaction
import logging

from apps.nexus_returns.models import Return
from apps.nexus_returns.tasks import analyse_return, process_qc_pass

logger = logging.getLogger(__name__)


class ReturnService:
    """
    Service layer for managing the Return lifecycle and status transitions.
    """

    @classmethod
    @transaction.atomic
    def initiate_return(cls, order, items_data, reason, reason_detail='', images=None):
        """
        Creates a new Return request and triggers AI analysis.
        """
        from apps.nexus_returns.models import ReturnLineItem
        
        ret = Return.objects.create(
            tenant=order.tenant,
            order=order,
            customer=order.customer,
            reason=reason,
            reason_detail=reason_detail,
            images_json=images or [],
            status='REQUESTED'
        )

        for item_data in items_data:
            ReturnLineItem.objects.create(
                tenant=order.tenant,
                return_request=ret,
                order_line_item=item_data['order_line_item'],
                quantity=item_data['quantity'],
                reason=item_data.get('reason', reason)
            )

        # Trigger async AI analysis
        analyse_return.delay(str(ret.id))
        
        return ret

    @classmethod
    @transaction.atomic
    def receive_package(cls, return_id, received_by=None):
        """
        Marks the return package as received at the warehouse.
        """
        ret = Return.objects.select_for_update().get(id=return_id)
        if ret.status not in ['PICKUP_SCHEDULED', 'IN_TRANSIT', 'REQUESTED', 'APPROVED', 'PICKED_UP', 'LABEL_GENERATED']:
            raise ValueError(f"Cannot receive return in {ret.status} status")

        now = timezone.now()
        ret.status = 'RECEIVED'
        ret.received_at_warehouse = now
        ret.save(update_fields=['status', 'received_at_warehouse', 'updated_at'])
        
        if hasattr(ret, 'shipment'):
            ret.shipment.received_at = now
            ret.shipment.save(update_fields=['received_at', 'updated_at'])

        logger.info("Return %s marked as RECEIVED", return_id)
        return ret

    @classmethod
    @transaction.atomic
    def complete_qc(cls, return_id, result, grade='A', notes='', photos=None, inspector=None):
        """
        Completes QC for a returned item.
        result: 'PASS' or 'FAIL'
        grade: 'A' (full refund + restock), 'B' (partial refund + refurbish), 'C' (no refund + scrap)
        """
        from apps.nexus_returns.models import Return, ReturnPolicy
        from django.utils import timezone

        if result not in ('PASS', 'FAIL'):
            raise ValueError("QC result must be PASS or FAIL")
        if grade not in ('A', 'B', 'C'):
            raise ValueError("QC grade must be A, B, or C")

        ret = Return.objects.select_for_update().get(id=return_id)
        if ret.status not in ('RECEIVED', 'QC_IN_PROGRESS'):
            raise ValueError(f'Cannot perform QC on return in {ret.status} status')

        ret.qc_result = result
        ret.qc_grade = grade
        ret.qc_notes = notes
        ret.qc_photos_json = photos or []
        ret.qc_completed_by = inspector
        ret.status = 'QC_PASSED' if result == 'PASS' else 'QC_FAILED'
        ret.save()

        # Grade-based refund calculation
        policy = ReturnPolicy.objects.filter(tenant=ret.tenant, is_active=True).first()
        order_value = ret.order.grand_total_paise

        if result == 'PASS':
            if grade == 'A':
                refund_pct = 100
            elif grade == 'B':
                refund_pct = int(policy.grade_b_refund_pct) if policy else 70
            else:
                refund_pct = 0
        else:
            # QC_FAIL: Grade C damaged by customer — no refund; Grade C defective — full refund
            if grade == 'C' and ret.reason in ('WRONG_PRODUCT', 'DAMAGED', 'NOT_AS_DESCRIBED'):
                refund_pct = 100  # Arrived damaged — full refund
            else:
                refund_pct = 0

        if ret.refund_amount_paise == 0:  # Don't overwrite if operator set it
            ret.refund_amount_paise = int(order_value * refund_pct / 100)
            ret.save(update_fields=['refund_amount_paise', 'updated_at'])

        from apps.nexus_returns.tasks import process_qc_pass, process_grade_c_scrap
        if result == 'PASS':
            process_qc_pass.delay(str(ret.id))
        elif grade == 'C':
            process_grade_c_scrap.delay(str(ret.id))

        logger.info('Return %s QC complete: result=%s grade=%s refund=%dp',
                    return_id, result, grade, ret.refund_amount_paise)
        return ret
