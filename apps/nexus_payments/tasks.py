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

                # Post to double-entry ledger (DR CASH, CR RECEIVABLES)
                try:
                    from apps.nexus_finance.ledger import post_entry, ACCOUNTS
                    post_entry(
                        tenant=tenant,
                        debits=[(ACCOUNTS.CASH, payment.amount_paise)],
                        credits=[(ACCOUNTS.RECEIVABLES, payment.amount_paise)],
                        description=f'Razorpay payment {gateway_ref} captured',
                        entity_type='Payment',
                        entity_id=str(payment.id),
                        idempotency_key=f'payment-captured-{payment.id}',
                    )
                except Exception as ledger_err:
                    logger.warning('Ledger post failed for payment %s: %s', payment.id, ledger_err)

                # Prometheus: payment capture counter
                try:
                    from apps.nexus_core.observability.metrics import metrics
                    metrics.counter(
                        'payments_captured_total',
                        tenant=str(tenant.pk), gateway='RAZORPAY',
                    ).inc()
                except Exception:
                    pass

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


@shared_task(bind=True, max_retries=5, default_retry_delay=120)
def process_payment_refund(self, refund_id: str, notes: dict = None):
    """
    Calls the payment provider to issue a refund, then:
    1. Updates Refund.status and gateway_ref
    2. Auto-creates a CreditNote if the order has an Invoice
    3. Notifies the customer

    On provider failure, marks Refund FAILED and retries.
    Closes RET-030, FIN-010.
    """
    try:
        from apps.nexus_payments.models import Payment, Refund

        refund = Refund.objects.all_tenants().get(id=refund_id)
        payment = refund.payment
        tenant = refund.tenant

        gateway = payment.gateway.upper() if payment.gateway else ''

        try:
            if gateway == 'RAZORPAY':
                from apps.nexus_payments.providers.razorpay_provider import RazorpayProvider
                provider = RazorpayProvider(tenant)
                result = provider.refund(
                    payment_id=payment.gateway_ref,
                    amount_paise=refund.amount_paise,
                    notes=notes or {'refund_id': str(refund.id)},
                )
                if result.success:
                    refund.gateway_ref = result.refund_id
                    refund.status = 'PROCESSING'
                    refund.save(update_fields=['gateway_ref', 'status', 'updated_at'])
                    logger.info(
                        'Razorpay refund initiated: %s → gateway_ref=%s',
                        refund_id, result.refund_id,
                    )
                else:
                    raise RuntimeError(f'Razorpay refund failed: {result.error}')
            else:
                # Other gateways: mark PROCESSING — handled by gateway-specific tasks
                refund.status = 'PROCESSING'
                refund.save(update_fields=['status', 'updated_at'])

        except Exception as exc:
            logger.error('Provider refund call failed for %s: %s', refund_id, exc)
            refund.status = 'FAILED'
            refund.save(update_fields=['status', 'updated_at'])
            raise self.retry(exc=exc)

        # ── Post to double-entry ledger (refund DR REVENUE, CR CASH) ──
        try:
            from apps.nexus_finance.ledger import post_entry, ACCOUNTS
            post_entry(
                tenant=tenant,
                debits=[(ACCOUNTS.REFUNDS, refund.amount_paise)],
                credits=[(ACCOUNTS.CASH, refund.amount_paise)],
                description=f'Refund {refund.id} for payment {payment.gateway_ref}',
                entity_type='Refund',
                entity_id=str(refund.id),
                idempotency_key=f'refund-initiated-{refund.id}',
            )
        except Exception as ledger_err:
            logger.warning('Ledger post failed for refund %s: %s', refund_id, ledger_err)

        # ── Auto-create CreditNote if an Invoice exists for this order ──
        _maybe_create_credit_note(refund, payment, tenant)

        # ── Notify customer ────────────────────────────────────────────
        _notify_customer_refund(refund, payment, tenant)

    except Refund.DoesNotExist:
        logger.error('Refund %s not found', refund_id)
    except Exception as exc:
        logger.exception('Unexpected error in process_payment_refund %s: %s', refund_id, exc)
        raise self.retry(exc=exc)


def _maybe_create_credit_note(refund, payment, tenant):
    """Creates a CreditNote against the invoice for this refund, if one exists."""
    try:
        from apps.nexus_finance.models import CreditNote, Invoice

        invoice = Invoice.objects.all_tenants().filter(
            tenant=tenant,
            order_id=payment.order_id,
        ).first()

        if not invoice:
            logger.debug(
                'No invoice found for order %s — skipping CreditNote',
                payment.order_id,
            )
            return

        # Idempotency: skip if CreditNote already exists for this refund
        if CreditNote.objects.all_tenants().filter(
            tenant=tenant, refund_id=refund.id,
        ).exists():
            return

        # Proportional GST breakdown (simple ratio of refund/invoice total)
        total = invoice.grand_total_paise or 1
        ratio = refund.amount_paise / total

        credit_note = CreditNote.objects.create(
            tenant=tenant,
            credit_note_number=CreditNote.next_number(tenant),
            invoice=invoice,
            refund_id=refund.id,
            amount_paise=refund.amount_paise,
            reason=_map_reason(refund.reason),
            cgst_paise=int(invoice.cgst_paise * ratio),
            sgst_paise=int(invoice.sgst_paise * ratio),
            igst_paise=int(invoice.igst_paise * ratio),
            cess_paise=int(invoice.cess_paise * ratio),
        )

        logger.info('CreditNote %s created for refund %s', credit_note.credit_note_number, refund.id)

        # Attempt PDF generation (non-fatal if it fails)
        try:
            pdf_path = credit_note.generate_pdf()
            logger.info('CreditNote PDF generated: %s', pdf_path)
            # In production, upload to S3/MinIO and set credit_note.pdf_url
        except Exception as pdf_exc:
            logger.warning('CreditNote PDF generation failed: %s', pdf_exc)

    except Exception as exc:
        logger.exception('_maybe_create_credit_note failed: %s', exc)


def _map_reason(refund_reason: str) -> str:
    """Maps Refund.reason to CreditNote.REASON_CHOICES."""
    mapping = {
        'ORDER_CANCELLED': 'CANCELLATION',
        'CUSTOMER_REQUESTED': 'RETURN',
        'RETURN': 'RETURN',
        'PRICE_ERROR': 'PRICE_CORRECTION',
    }
    return mapping.get(refund_reason.upper() if refund_reason else '', 'OTHER')


def _notify_customer_refund(refund, payment, tenant):
    """Sends a refund notification to the customer (best-effort)."""
    try:
        if not payment.order_id:
            return
        from apps.nexus_orders.models import Order
        order = Order.objects.all_tenants().filter(
            tenant=tenant, id=str(payment.order_id),
        ).first()
        if not order:
            return

        # Try to send notification via the notifications framework
        try:
            from apps.nexus_notifications.tasks import send_notification
            send_notification.delay(
                tenant_id=str(tenant.id),
                notification_type='REFUND_INITIATED',
                object_id=str(refund.id),
                extra={
                    'amount_paise': refund.amount_paise,
                    'order_number': getattr(order, 'order_number', ''),
                },
            )
        except ImportError:
            logger.debug('nexus_notifications not available — skipping refund notification')
    except Exception as exc:
        logger.warning('_notify_customer_refund failed (non-fatal): %s', exc)


@shared_task(bind=True, max_retries=3)
def process_cashfree_webhook(self, tenant_id: str, event_type: str, payload: dict):
    """Processes a verified Cashfree webhook event."""
    try:
        from django.db import models as db_models
        from apps.nexus_core.models import Tenant
        from apps.nexus_payments.models import Payment

        tenant = Tenant.objects.get(id=tenant_id)
        logger.info("Cashfree webhook: %s for tenant %s", event_type, tenant_id)

        if event_type in ('PAYMENT_SUCCESS_WEBHOOK', 'payment.captured'):
            cf_payment_id = str(
                payload.get('data', {}).get('payment', {}).get('cf_payment_id', '')
                or payload.get('cfPaymentId', '')
            )
            payment = Payment.objects.all_tenants().filter(
                tenant=tenant, gateway='CASHFREE', gateway_ref=cf_payment_id,
            ).first()
            if payment and payment.status != 'CAPTURED':
                payment.status = 'CAPTURED'
                payment.captured_at = timezone.now()
                payment.webhook_payload = payload
                payment.save(update_fields=['status', 'captured_at', 'webhook_payload', 'updated_at'])

                from apps.nexus_orders.models import Order
                order = Order.objects.all_tenants().filter(
                    tenant=tenant, id=str(payment.order_id),
                ).first()
                if order:
                    order.payment_status = 'PAID'
                    order.save(update_fields=['payment_status', 'updated_at'])
                    try:
                        from apps.nexus_orders.tasks import auto_confirm_paid_order
                        auto_confirm_paid_order.delay(str(order.id), str(tenant.id))
                    except Exception:
                        logger.exception('auto_confirm_paid_order failed for order %s', order.id)

        elif event_type in ('PAYMENT_FAILED_WEBHOOK', 'payment.failed'):
            cf_payment_id = str(
                payload.get('data', {}).get('payment', {}).get('cf_payment_id', '')
                or payload.get('cfPaymentId', '')
            )
            payment = Payment.objects.all_tenants().filter(
                tenant=tenant, gateway='CASHFREE', gateway_ref=cf_payment_id,
            ).first()
            if payment:
                payment.status = 'FAILED'
                payment.webhook_payload = payload
                payment.save(update_fields=['status', 'webhook_payload', 'updated_at'])

        elif event_type in ('REFUND_PROCESSED_WEBHOOK', 'refund.processed'):
            cf_refund_id = str(
                payload.get('data', {}).get('refund', {}).get('cf_refund_id', '')
                or payload.get('cfRefundId', '')
            )
            from apps.nexus_payments.models import Refund
            refund = Refund.objects.all_tenants().filter(
                tenant=tenant, gateway_ref=cf_refund_id,
            ).first()
            if refund:
                refund.status = 'COMPLETED'
                refund.completed_at = timezone.now()
                refund.save(update_fields=['status', 'completed_at', 'updated_at'])

    except Exception as exc:
        logger.exception("Error processing Cashfree webhook: %s", exc)
        raise self.retry(exc=exc, countdown=60)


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
                    try:
                        from apps.nexus_orders.tasks import auto_confirm_paid_order
                        auto_confirm_paid_order.delay(str(order.id), str(tenant.id))
                    except Exception:
                        logger.exception('auto_confirm_paid_order failed for order %s', order.id)

        elif code in ('PAYMENT_DECLINED', 'PAYMENT_CANCELLED'):
            logger.info("PhonePe payment failed: %s — code: %s", merchant_txn_id, code)

    except Exception as exc:
        logger.exception("Error processing PhonePe webhook: %s", exc)
        raise self.retry(exc=exc, countdown=60)
