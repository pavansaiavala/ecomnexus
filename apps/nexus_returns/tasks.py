import logging

from celery import shared_task
from django.utils import timezone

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

        # 1. Trigger refund — create a Refund record then dispatch process_payment_refund
        if ret.refund_amount_paise > 0:
            try:
                from apps.nexus_payments.models import Payment, Refund
                payment = Payment.objects.filter(
                    order_id=ret.order_id, status='CAPTURED',
                ).first()
                if payment:
                    refund, created = Refund.objects.get_or_create(
                        payment=payment,
                        tenant=ret.tenant,
                        defaults={
                            'amount_paise': ret.refund_amount_paise,
                            'reason': 'RETURN',
                            'status': 'INITIATED',
                        },
                    )
                    if created:
                        from apps.nexus_payments.tasks import process_payment_refund
                        process_payment_refund.delay(str(refund.id))
            except Exception:
                logger.warning("Could not trigger refund for return %s", return_id)

        # 2. Restock inventory (Partial return support)
        try:
            from apps.nexus_orders.services.inventory_service import InventoryService
            InventoryService.return_to_stock(ret.order, line_items=ret.line_items.all())
        except Exception as inv_err:
            logger.warning("Could not restock for return %s: %s", return_id, inv_err)

        # 3. Increment OrderLineItem.returned_quantity so the Gate-1 return
        # quantity validator correctly blocks repeat-returns beyond ordered qty.
        try:
            from django.db import transaction
            from django.db.models import F
            from apps.nexus_orders.models import OrderLineItem

            with transaction.atomic():
                for rli in ret.line_items.filter(is_deleted=False).select_related('order_line_item'):
                    if rli.order_line_item_id and rli.quantity > 0:
                        OrderLineItem.objects.filter(
                            pk=rli.order_line_item_id,
                        ).update(
                            returned_quantity=F('returned_quantity') + rli.quantity,
                            updated_at=timezone.now(),
                        )
        except Exception as inc_err:
            logger.exception(
                "Could not increment returned_quantity for return %s: %s",
                return_id, inc_err,
            )

        # 4. Mark as refunded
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
    """
    Generate a real reverse pickup label by calling the carrier API.
    For Shiprocket: POST /v1/external/orders/create/return
    Falls back to stub URL if carrier not configured.
    """
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_returns.models import Return
        from django.utils import timezone

        ret = Return.objects.all_tenants().get(id=return_id)
        set_current_tenant(ret.tenant)

        if ret.status not in ('APPROVED', 'LABEL_GENERATION_FAILED'):
            logger.info('Return %s in status %s — skipping label generation', return_id, ret.status)
            return

        label_url = _generate_shiprocket_return_label(ret)

        if label_url:
            ret.status    = 'LABEL_GENERATED'
            ret.label_url = label_url
        else:
            # Graceful fallback — set status but flag as stub
            ret.status    = 'LABEL_GENERATED'
            ret.label_url = f'https://labels.ecomnexus.com/return/{return_id}.pdf'
            logger.warning(
                'Return %s: Shiprocket not configured or failed — stub label URL set',
                return_id,
            )

        ret.label_generated_at = timezone.now()
        ret.save(update_fields=['status', 'label_url', 'label_generated_at', 'updated_at'])
        logger.info('Return %s: label generated — %s', return_id, ret.label_url)

    except Exception as exc:
        logger.exception('generate_return_label failed for %s', return_id)
        # Mark as failed so ops team is alerted
        try:
            from apps.nexus_returns.models import Return
            Return.objects.all_tenants().filter(id=return_id).update(
                status='LABEL_GENERATION_FAILED'
            )
        except Exception:
            pass
        raise self.retry(exc=exc, countdown=60)


def _generate_shiprocket_return_label(ret) -> str:
    """
    Call Shiprocket return order creation API.
    POST https://apiv2.shiprocket.in/v1/external/orders/create/return

    Returns label_url on success, empty string on failure.
    """
    import requests
    from apps.nexus_core.models import TenantSettings

    # Get Shiprocket auth token (reuse existing helper pattern)
    token = TenantSettings.get(ret.tenant, 'shiprocket_auth_token', '')
    if not token:
        # Try to login first
        email  = TenantSettings.get(ret.tenant, 'shiprocket_email', '')
        passwd = TenantSettings.get(ret.tenant, 'shiprocket_password', '')
        if not all([email, passwd]):
            return ''
        try:
            r = requests.post(
                'https://apiv2.shiprocket.in/v1/external/auth/login',
                json={'email': email, 'password': passwd},
                timeout=15,
            )
            r.raise_for_status()
            token = r.json().get('token', '')
            TenantSettings.set(ret.tenant, 'shiprocket_auth_token', token, 'STRING')
        except Exception:
            return ''

    if not token:
        return ''

    # Get original order info
    order = ret.order
    customer = ret.customer
    addr = customer.addresses.filter(is_default=True).first()
    pickup_name = TenantSettings.get(ret.tenant, 'shiprocket_pickup_location', 'Primary')

    # Build return order payload
    payload = {
        'order_id':          order.order_number,
        'order_date':        order.created_at.strftime('%Y-%m-%d'),
        'channel_id':        '',
        'pickup_customer_name': customer.name,
        'pickup_address':    addr.line1 if addr else '',
        'pickup_address_2':  addr.line2 if addr else '',
        'pickup_city':       addr.city if addr else '',
        'pickup_state':      addr.state if addr else '',
        'pickup_country':    'India',
        'pickup_pincode':    addr.pincode if addr else '',
        'pickup_email':      customer.email or '',
        'pickup_phone':      customer.phone,
        'shipping_customer_name': TenantSettings.get(ret.tenant, 'company_name', 'Ecom Nexus'),
        'shipping_address':  TenantSettings.get(ret.tenant, 'warehouse_address_line1', ''),
        'shipping_city':     TenantSettings.get(ret.tenant, 'warehouse_city', ''),
        'shipping_country':  'India',
        'shipping_pincode':  TenantSettings.get(ret.tenant, 'warehouse_pincode', ''),
        'shipping_email':    TenantSettings.get(ret.tenant, 'warehouse_email', ''),
        'shipping_phone':    TenantSettings.get(ret.tenant, 'warehouse_phone', ''),
        'order_items': [
            {
                'name': line.product_name if hasattr(line, 'product_name') else 'Product',
                'sku':  line.sku if hasattr(line, 'sku') else '',
                'units': line.qty if hasattr(line, 'qty') else 1,
                'selling_price': 0,
            }
            for line in ret.return_lines.filter(is_deleted=False)[:5]
        ] or [{'name': 'Return Item', 'sku': '', 'units': 1, 'selling_price': 0}],
        'payment_method': 'Prepaid',
        'sub_total': ret.refund_amount_paise / 100 if ret.refund_amount_paise else 0,
        'weight': 0.5,  # default 500g; ideally sum from order line items
        'comment': f'Return for order {order.order_number}. Reason: {ret.reason}',
    }

    try:
        headers = {
            'Authorization': f'Bearer {token}',
            'Content-Type': 'application/json',
        }
        r = requests.post(
            'https://apiv2.shiprocket.in/v1/external/orders/create/return',
            json=payload,
            headers=headers,
            timeout=20,
        )

        if r.status_code == 401:
            TenantSettings.set(ret.tenant, 'shiprocket_auth_token', '', 'STRING')
            return ''

        r.raise_for_status()
        data = r.json()

        label_url = data.get('label_url', '') or data.get('shipment_label_link', '')
        awb = data.get('awb_code', '')

        if awb:
            # Store AWB on ReturnShipment if exists
            from apps.nexus_returns.models import ReturnShipment
            ReturnShipment.objects.filter(
                return_request=ret, is_deleted=False
            ).update(awb=awb)

        logger.info('Shiprocket return label created for %s: AWB=%s label=%s', ret.id, awb, label_url)
        return label_url or f'https://apiv2.shiprocket.in/label/{data.get("shipment_id", "")}'

    except Exception as exc:
        logger.error('Shiprocket return label API failed for return %s: %s', ret.id, exc)
        return ''
