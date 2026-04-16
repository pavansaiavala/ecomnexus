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
        if ret.status not in ['PICKUP_SCHEDULED', 'IN_TRANSIT', 'REQUESTED', 'APPROVED']:
            raise ValueError(f"Cannot receive return in {ret.status} status")

        ret.status = 'RECEIVED'
        ret.save(update_fields=['status', 'updated_at'])
        
        if hasattr(ret, 'shipment'):
            ret.shipment.received_at = timezone.now()
            ret.shipment.save(update_fields=['received_at', 'updated_at'])

        logger.info("Return %s marked as RECEIVED", return_id)
        return ret

    @classmethod
    @transaction.atomic
    def complete_qc(cls, return_id, result, notes='', photos=None, inspector=None):
        """
        Completes the Quality Check for a returned item.
        Triggers automated restock and refund if PASS.
        """
        if result not in ['PASS', 'FAIL']:
            raise ValueError("QC result must be PASS or FAIL")

        ret = Return.objects.select_for_update().get(id=return_id)
        if ret.status != 'RECEIVED':
            raise ValueError(f"Cannot perform QC on return in {ret.status} status")

        ret.status = 'QC_PASS' if result == 'PASS' else 'QC_FAIL'
        ret.qc_result = result
        ret.qc_notes = notes
        ret.qc_photos_json = photos or []
        ret.qc_completed_by = inspector
        ret.save(update_fields=['status', 'qc_result', 'qc_notes', 'qc_photos_json', 'qc_completed_by', 'updated_at'])

        if hasattr(ret, 'shipment'):
            ret.shipment.qc_completed_at = timezone.now()
            ret.shipment.save(update_fields=['qc_completed_at', 'updated_at'])

        if result == 'PASS':
            # Trigger async fulfillment of refund and restock
            process_qc_pass.delay(str(ret.id))
            logger.info("Return %s: QC PASS — background processing started", return_id)
        else:
            logger.info("Return %s: QC FAIL — manual intervention required", return_id)

        return ret
