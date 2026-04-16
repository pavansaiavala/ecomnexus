import logging

from celery import shared_task

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=2)
def analyse_return(self, return_id: str):
    """AI pre-analysis of a return request via Zeron."""
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_returns.models import Return
        from apps.nexus_zeron.services.router import run_inference

        ret = Return.objects.all_tenants().get(id=return_id)
        set_current_tenant(ret.tenant)

        context = {
            'order_id': str(ret.order_id),
            'product_name': '',
            'sku': '',
            'return_reason': ret.reason,
            'days_since_delivery': '',
            'return_window': '7',
            'lifetime_value': str(ret.customer.lifetime_value),
            'previous_returns': str(ret.customer.returns.count()),
            'has_images': str(bool(ret.images_json)),
        }

        # Fill product info from first line item
        first_item = ret.line_items.first()
        if first_item:
            context['product_name'] = first_item.order_line_item.product_name
            context['sku'] = first_item.order_line_item.sku

        result = run_inference(
            task_type='return_analysis',
            system_prompt=(
                "Analyse this return request. Look at the images provided to verify product condition and reason. "
                "Respond with JSON: "
                '{"verdict": "APPROVE|REJECT|INVESTIGATE", '
                '"confidence": 0-100, "reasoning": "...", '
                '"flags": ["wrong_item", "damaged", "seal_broken", "used"]}'
            ),
            user_input=str(context),
            image_urls=ret.images_json,
        )

        if result.success and isinstance(result.output, dict):
            ret.ai_verdict = result.output.get('verdict', '')
            ret.ai_confidence = result.output.get('confidence', 0)
            ret.ai_reasoning = result.output.get('reasoning', '')
            ret.ai_flags_json = result.output.get('flags', [])
            ret.save(update_fields=[
                'ai_verdict', 'ai_confidence', 'ai_reasoning', 'ai_flags_json', 'updated_at',
            ])

        logger.info("Return %s analysed: verdict=%s confidence=%d",
                     return_id, ret.ai_verdict, ret.ai_confidence)

    except Exception as exc:
        logger.exception("Return analysis failed for %s", return_id)
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def process_qc_pass(self, return_id: str):
    """After QC pass: trigger refund and restock inventory."""
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_returns.models import Return

        ret = Return.objects.all_tenants().get(id=return_id)
        set_current_tenant(ret.tenant)

        # 1. Trigger refund
        if ret.refund_amount_paise > 0:
            try:
                from apps.nexus_payments.models import Payment
                payment = Payment.objects.filter(
                    order_id=ret.order_id, status='CAPTURED',
                ).first()
                if payment:
                    from apps.nexus_payments.tasks import initiate_refund
                    initiate_refund.delay(str(payment.id), str(ret.order_id))
            except Exception:
                logger.warning("Could not trigger refund for return %s", return_id)

        # 2. Restock inventory (Partial return support)
        try:
            from apps.nexus_orders.services.inventory_service import InventoryService
            InventoryService.return_to_stock(ret.order, line_items=ret.line_items.all())
        except Exception as inv_err:
            logger.warning("Could not restock for return %s: %s", return_id, inv_err)

        # 3. Mark as refunded
        ret.status = 'REFUNDED'
        ret.save(update_fields=['status', 'updated_at'])

        logger.info("Return %s: QC pass processed — refund + restock", return_id)

    except Exception as exc:
        logger.exception("process_qc_pass failed for %s", return_id)
        raise self.retry(exc=exc, countdown=120)
