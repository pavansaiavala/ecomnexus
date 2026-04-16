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


@shared_task(bind=True, max_retries=3)
def process_grade_c_scrap(self, return_id: str):
    """Grade C return: write-off damaged stock via StockService.OUTBOUND_SCRAPPED."""
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_returns.models import Return
        from apps.nexus_inventory.services.stock_service import StockService

        ret = Return.objects.all_tenants().get(id=return_id)
        set_current_tenant(ret.tenant)

        warehouse_id = str(ret.order.warehouse_id or 'DEFAULT')
        for line in ret.line_items.all():
            try:
                StockService.write_movement(
                    tenant=ret.tenant,
                    product=line.order_line_item.product,
                    variant=line.order_line_item.variant,
                    warehouse_id=warehouse_id,
                    movement_type='OUTBOUND_SCRAPPED',
                    qty_delta=-line.quantity,
                    reference_type='RETURN',
                    reference_id=str(ret.id),
                    notes=f'Grade C scrap write-off — return {return_id}',
                )
            except Exception:
                logger.exception('Grade C scrap failed for line %s', line.id)

        ret.status = 'CLOSED'
        from django.utils import timezone
        ret.closed_at = timezone.now()
        ret.save(update_fields=['status', 'closed_at', 'updated_at'])
        logger.info('Return %s: Grade C scrapped and closed', return_id)
    except Exception as exc:
        logger.exception('process_grade_c_scrap failed for %s', return_id)
        raise self.retry(exc=exc, countdown=120)


@shared_task(bind=True, max_retries=3)
def generate_return_label(self, return_id: str):
    """Generate reverse pickup label via carrier API (stub for Phase 8)."""
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_returns.models import Return
        from django.utils import timezone

        ret = Return.objects.all_tenants().get(id=return_id)
        set_current_tenant(ret.tenant)

        # Phase 8 stub — full carrier API call in Phase 11 (logistics integration)
        ret.status = 'LABEL_GENERATED'
        ret.label_generated_at = timezone.now()
        ret.label_url = f'https://labels.ecomnexus.com/return/{return_id}.pdf'  # stub URL
        ret.save(update_fields=['status', 'label_generated_at', 'label_url', 'updated_at'])
        logger.info('Return %s: label generated (stub)', return_id)
    except Exception as exc:
        logger.exception('generate_return_label failed for %s', return_id)
        raise self.retry(exc=exc, countdown=60)
