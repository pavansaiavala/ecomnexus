import logging

from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def initiate_refund(self, payment_id: str, order_id: str):
    """
    Initiates a refund for a cancelled paid order.
    Calls the appropriate gateway refund API based on Payment.gateway.
    Updates Payment.status and creates a Refund record.
    """
    try:
        from apps.nexus_payments.models import Payment, Refund

        payment = Payment.objects.all_tenants().get(id=payment_id)

        if payment.status not in ('CAPTURED', 'PAID'):
            logger.info("Payment %s: not in refundable state (%s)", payment_id, payment.status)
            return

        # Create Refund record immediately — mark as INITIATED
        refund, created = Refund.objects.all_tenants().get_or_create(
            payment=payment,
            tenant=payment.tenant,
            defaults={
                'amount_paise': payment.amount_paise,
                'reason': 'ORDER_CANCELLED',
                'status': 'INITIATED',
            }
        )

        if not created:
            logger.info("Payment %s: refund already exists", payment_id)
            return

        # Gateway-specific refund call
        gateway = payment.gateway.upper() if payment.gateway else ''

        try:
            if gateway == 'RAZORPAY':
                _razorpay_refund(payment, refund)
            elif gateway == 'CASHFREE':
                _cashfree_refund(payment, refund)
            elif gateway == 'PHONEPE':
                _phonepe_refund(payment, refund)
            else:
                refund.status = 'FAILED'
                refund.save(update_fields=['status'])
                logger.warning(
                    "Payment %s: unknown gateway %s — manual refund required",
                    payment_id, gateway,
                )
                return

            refund.status = 'PROCESSING'
            refund.save(update_fields=['status', 'updated_at'])
            logger.info("Payment %s: refund initiated via %s", payment_id, gateway)

        except Exception:
            refund.status = 'FAILED'
            refund.save(update_fields=['status'])
            raise

    except Payment.DoesNotExist:
        logger.error("Payment %s not found for refund", payment_id)
        return
    except Exception as exc:
        logger.exception("Error in initiate_refund for %s: %s", payment_id, exc)
        raise self.retry(exc=exc, countdown=120)


def _razorpay_refund(payment, refund):
    """Initiate Razorpay refund via API."""
    from apps.nexus_core.models import TenantSettings

    key_id = TenantSettings.get(payment.tenant, 'razorpay_key_id', '')
    key_secret = TenantSettings.get(payment.tenant, 'razorpay_key_secret', '')

    if not key_id or not key_secret:
        raise ValueError("Razorpay credentials not configured for tenant")

    import razorpay
    client = razorpay.Client(auth=(key_id, key_secret))

    response = client.payment.refund(
        payment.gateway_ref,
        {
            "amount": refund.amount_paise,
            "speed": "normal",
            "notes": {"order_id": str(refund.payment.order_id)},
            "receipt": str(refund.id)[:40],
        }
    )

    refund.gateway_ref = response.get('id', '')
    refund.save(update_fields=['gateway_ref'])


def _cashfree_refund(payment, refund):
    """Initiate Cashfree refund via API."""
    import requests

    from apps.nexus_core.models import TenantSettings

    app_id = TenantSettings.get(payment.tenant, 'cashfree_app_id', '')
    secret_key = TenantSettings.get(payment.tenant, 'cashfree_secret_key', '')

    if not app_id or not secret_key:
        raise ValueError("Cashfree credentials not configured for tenant")

    url = f"https://api.cashfree.com/pg/orders/{payment.gateway_ref}/refunds"
    headers = {
        "x-client-id": app_id,
        "x-client-secret": secret_key,
        "x-api-version": "2023-08-01",
        "Content-Type": "application/json",
    }
    payload = {
        "refund_amount": refund.amount_paise / 100,
        "refund_id": str(refund.id)[:40],
        "refund_note": "Order cancelled",
    }

    response = requests.post(url, json=payload, headers=headers, timeout=30)
    response.raise_for_status()
    data = response.json()

    refund.gateway_ref = data.get('cf_refund_id', '')
    refund.save(update_fields=['gateway_ref'])


def _phonepe_refund(payment, refund):
    """PhonePe refund — mark as pending manual processing."""
    refund.status = 'INITIATED'
    refund.reason = 'ORDER_CANCELLED — PhonePe refund requires manual processing via dashboard'
    refund.save(update_fields=['status', 'reason'])


@shared_task(bind=True, max_retries=3)
def track_cod_remittance(self, order_id: str):
    """
    Creates a CODRemittance record when a COD order is delivered.
    The finance module will later match this against carrier settlements.
    """
    try:
        from apps.nexus_orders.models import Order
        from apps.nexus_payments.models import CODRemittance

        order = Order.objects.all_tenants().get(id=order_id)

        if not order.is_cod:
            return

        # Idempotent — skip if already exists
        if CODRemittance.objects.all_tenants().filter(
            tenant=order.tenant,
            order=order,
        ).exists():
            logger.info("COD remittance already exists for order %s", order_id)
            return

        # Get AWB from logistics if available
        awb = ''
        carrier_code = order.selected_carrier_code or ''
        try:
            from apps.nexus_logistics.models import Shipment
            shipment = Shipment.objects.all_tenants().filter(
                order=order, tenant=order.tenant
            ).order_by('-created_at').first()
            if shipment:
                awb = shipment.awb or ''
                carrier_code = shipment.carrier.code if shipment.carrier else carrier_code
        except Exception:
            pass

        CODRemittance.objects.create(
            tenant=order.tenant,
            order=order,
            awb=awb,
            carrier=carrier_code,
            carrier_code=carrier_code,
            expected_paise=order.grand_total_paise,
            received_paise=0,
            status='PENDING',
        )

        logger.info("COD remittance record created for order %s, AWB: %s", order_id, awb)

    except Exception as exc:
        logger.exception("Error in track_cod_remittance for %s: %s", order_id, exc)
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def process_razorpay_webhook(self, tenant_id: str, event_type: str, payload: dict):
    """
    Processes a verified Razorpay webhook event.
    Handles: payment.captured, payment.failed, refund.processed
    """
    try:
        from apps.nexus_core.models import Tenant
        from apps.nexus_payments.models import Payment

        tenant = Tenant.objects.get(id=tenant_id)

        if event_type == 'payment.captured':
            payment_entity = payload.get('payload', {}).get('payment', {}).get('entity', {})
            gateway_ref = payment_entity.get('id', '')

            payment = Payment.objects.all_tenants().filter(
                tenant=tenant, gateway_ref=gateway_ref,
            ).first()

            if payment and payment.status != 'CAPTURED':
                payment.status = 'CAPTURED'
                payment.captured_at = timezone.now()
                payment.webhook_payload = payload
                payment.save(update_fields=[
                    'status', 'captured_at', 'webhook_payload', 'updated_at'
                ])

                # Update order payment_status
                from apps.nexus_orders.models import Order
                order = Order.objects.all_tenants().filter(
                    tenant=tenant, id=str(payment.order_id),
                ).first()
                if order:
                    order.payment_status = 'PAID'
                    order.save(update_fields=['payment_status', 'updated_at'])
                    logger.info(
                        "Razorpay payment.captured: order %s marked PAID",
                        order.order_number,
                    )

                    # Auto-confirm order if still PENDING_PAYMENT
                    try:
                        from apps.nexus_orders.tasks import auto_confirm_paid_order
                        auto_confirm_paid_order.delay(str(order.id), str(tenant.id))
                    except ImportError:
                        pass
                    except Exception:
                        logger.exception('auto_confirm_paid_order dispatch failed for order %s', order.id)

        elif event_type == 'payment.failed':
            payment_entity = payload.get('payload', {}).get('payment', {}).get('entity', {})
            gateway_ref = payment_entity.get('id', '')

            payment = Payment.objects.all_tenants().filter(
                tenant=tenant, gateway_ref=gateway_ref,
            ).first()

            if payment:
                payment.status = 'FAILED'
                payment.webhook_payload = payload
                payment.save(update_fields=['status', 'webhook_payload', 'updated_at'])
                logger.info("Razorpay payment.failed: %s", gateway_ref)

        elif event_type == 'refund.processed':
            refund_entity = payload.get('payload', {}).get('refund', {}).get('entity', {})

            from apps.nexus_payments.models import Refund
            refund = Refund.objects.all_tenants().filter(
                tenant=tenant,
                gateway_ref=refund_entity.get('id', ''),
            ).first()

            if refund:
                refund.status = 'COMPLETED'
                refund.completed_at = timezone.now()
                refund.save(update_fields=['status', 'completed_at', 'updated_at'])
                logger.info("Razorpay refund.processed: %s", refund.id)

    except Exception as exc:
        logger.exception("Error processing Razorpay webhook: %s", exc)
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def process_cashfree_webhook(self, tenant_id: str, event_type: str, payload: dict):
    """Processes a verified Cashfree webhook event."""
    logger.info("Cashfree webhook: %s for tenant %s", event_type, tenant_id)
    # Same pattern as Razorpay — dispatch by event_type


@shared_task(bind=True, max_retries=3)
def process_phonepe_webhook(self, tenant_id: str, event: dict):
    """Processes a PhonePe payment callback event."""
    try:
        code = event.get('code', '')
        merchant_txn_id = event.get('data', {}).get('merchantTransactionId', '')

        if not merchant_txn_id:
            return

        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_payments.models import Payment, PaymentLink

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        if code == 'PAYMENT_SUCCESS':
            payment_link = PaymentLink.objects.filter(
                tenant=tenant, gateway='PHONEPE',
            ).first()

            if payment_link:
                Payment.objects.create(
                    tenant=tenant,
                    order_id=payment_link.order_id,
                    amount_paise=event.get('data', {}).get('amount', 0),
                    currency='INR',
                    method='UPI',
                    gateway='PHONEPE',
                    gateway_ref=event.get('data', {}).get('transactionId', ''),
                    status='CAPTURED',
                    captured_at=timezone.now(),
                    webhook_payload=event,
                )

                from apps.nexus_orders.models import Order
                order = Order.objects.filter(
                    tenant=tenant, id=str(payment_link.order_id),
                ).first()
                if order:
                    order.payment_status = 'PAID'
                    order.save(update_fields=['payment_status', 'updated_at'])
                    logger.info("PhonePe payment success: order %s", order.order_number)

        elif code in ('PAYMENT_DECLINED', 'PAYMENT_CANCELLED'):
            logger.info("PhonePe payment failed: %s — code: %s", merchant_txn_id, code)

    except Exception as exc:
        logger.exception("Error processing PhonePe webhook: %s", exc)
        raise self.retry(exc=exc, countdown=60)
