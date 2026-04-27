import hashlib
import hmac
import json
import logging

from django.db import models, transaction
from django.utils import timezone
from rest_framework import serializers as drf_serializers
from rest_framework import status as http_status
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.nexus_core.permissions import IsFinanceOrAbove, IsNexusAuthenticated

from .models import CODRemittance, Payment, PaymentLink, Refund
from .serializers import (
    CODRemittanceSerializer,
    PaymentLinkSerializer,
    PaymentSerializer,
    RefundSerializer,
)

webhook_logger = logging.getLogger(__name__)


class PaymentViewSet(viewsets.ModelViewSet):
    serializer_class = PaymentSerializer
    filterset_fields = ['status', 'method', 'gateway']
    search_fields = ['gateway_ref']
    ordering_fields = ['created_at', 'amount_paise']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsFinanceOrAbove()]

    def get_queryset(self):
        return Payment.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class RefundViewSet(viewsets.ModelViewSet):
    serializer_class = RefundSerializer
    filterset_fields = ['status', 'payment']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsFinanceOrAbove()]

    def get_queryset(self):
        return Refund.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class PaymentLinkViewSet(viewsets.ModelViewSet):
    serializer_class = PaymentLinkSerializer
    filterset_fields = ['gateway']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsFinanceOrAbove()]

    def get_queryset(self):
        return PaymentLink.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class CODRemittanceViewSet(viewsets.ModelViewSet):
    serializer_class = CODRemittanceSerializer
    filterset_fields = ['status', 'carrier']
    search_fields = ['awb', 'remittance_ref']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsFinanceOrAbove()]

    def get_queryset(self):
        return CODRemittance.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class RazorpayWebhookView(APIView):
    """
    POST /api/payments/webhooks/razorpay/
    Verifies X-Razorpay-Signature HMAC-SHA256 before processing.
    Fail-closed: missing tenant/credentials returns 503, invalid signature returns 401.
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        tenant_schema = request.headers.get('X-Nexus-Tenant', '')
        if not tenant_schema:
            webhook_logger.warning("Razorpay webhook: missing X-Nexus-Tenant header")
            return Response({'error': 'Service unavailable'}, status=503)

        try:
            from apps.nexus_core.models import Tenant, TenantSettings
            tenant = Tenant.objects.get(schema_name=tenant_schema)
        except Tenant.DoesNotExist:
            webhook_logger.warning("Razorpay webhook: invalid tenant %s", tenant_schema)
            return Response({'error': 'Service unavailable'}, status=503)

        webhook_secret = TenantSettings.get(tenant, 'razorpay_webhook_secret', '')
        if not webhook_secret:
            webhook_logger.warning("Razorpay webhook: secret not configured for tenant %s", tenant_schema)
            return Response({'error': 'Service unavailable'}, status=503)

        signature = request.headers.get('X-Razorpay-Signature', '')
        if not signature:
            webhook_logger.warning("Razorpay webhook: missing signature for tenant %s", tenant_schema)
            return Response({'error': 'Unauthorized'}, status=401)

        raw_body = request.body
        expected = hmac.new(
            webhook_secret.encode('utf-8'), raw_body, hashlib.sha256
        ).hexdigest()

        if not hmac.compare_digest(expected, signature):
            webhook_logger.warning("Razorpay webhook: invalid signature for tenant %s", tenant_schema)
            return Response({'error': 'Unauthorized'}, status=401)

        try:
            event = json.loads(raw_body)
        except json.JSONDecodeError:
            webhook_logger.warning("Razorpay webhook: invalid JSON for tenant %s", tenant_schema)
            return Response({'error': 'Invalid JSON'}, status=400)

        from apps.nexus_payments.tasks import process_razorpay_webhook
        process_razorpay_webhook.delay(
            tenant_id=str(tenant.id),
            event_type=event.get('event', ''),
            payload=event,
        )
        return Response({'status': 'received'}, status=200)


class CashfreeWebhookView(APIView):
    """
    POST /api/payments/webhooks/cashfree/
    Verifies x-webhook-signature HMAC-SHA256 of timestamp + body.
    Fail-closed: missing tenant/credentials returns 503, invalid signature returns 401.
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        tenant_schema = request.headers.get('X-Nexus-Tenant', '')
        if not tenant_schema:
            webhook_logger.warning("Cashfree webhook: missing X-Nexus-Tenant header")
            return Response({'error': 'Service unavailable'}, status=503)

        try:
            from apps.nexus_core.models import Tenant, TenantSettings
            tenant = Tenant.objects.get(schema_name=tenant_schema)
        except Tenant.DoesNotExist:
            webhook_logger.warning("Cashfree webhook: invalid tenant %s", tenant_schema)
            return Response({'error': 'Service unavailable'}, status=503)

        secret = TenantSettings.get(tenant, 'cashfree_webhook_secret', '')
        if not secret:
            webhook_logger.warning("Cashfree webhook: secret not configured for tenant %s", tenant_schema)
            return Response({'error': 'Service unavailable'}, status=503)

        timestamp = request.headers.get('x-webhook-timestamp', '')
        signature = request.headers.get('x-webhook-signature', '')
        if not timestamp or not signature:
            webhook_logger.warning("Cashfree webhook: missing timestamp or signature for tenant %s", tenant_schema)
            return Response({'error': 'Unauthorized'}, status=401)

        raw_body = request.body
        expected = hmac.new(
            secret.encode(), timestamp.encode() + raw_body, hashlib.sha256
        ).hexdigest()

        if not hmac.compare_digest(expected, signature):
            webhook_logger.warning("Cashfree webhook: invalid signature for tenant %s", tenant_schema)
            return Response({'error': 'Unauthorized'}, status=401)

        try:
            event = json.loads(raw_body)
        except json.JSONDecodeError:
            webhook_logger.warning("Cashfree webhook: invalid JSON for tenant %s", tenant_schema)
            return Response({'error': 'Invalid JSON'}, status=400)

        from apps.nexus_payments.tasks import process_cashfree_webhook
        process_cashfree_webhook.delay(
            tenant_id=str(tenant.id),
            event_type=event.get('type', ''),
            payload=event,
        )
        return Response({'status': 'received'}, status=200)


class PhonePeWebhookView(APIView):
    """
    POST /api/payments/webhooks/phonepe/
    Receives PhonePe payment status callbacks.
    X-VERIFY = SHA256(base64_payload + "/pg/v1/status" + salt_key) + "###" + salt_index
    Fail-closed: missing tenant/credentials returns 503, invalid signature returns 401.
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        import base64

        tenant_schema = request.headers.get('X-Nexus-Tenant', '')
        if not tenant_schema:
            webhook_logger.warning("PhonePe webhook: missing X-Nexus-Tenant header")
            return Response({'error': 'Service unavailable'}, status=503)

        try:
            from apps.nexus_core.models import Tenant, TenantSettings
            tenant = Tenant.objects.get(schema_name=tenant_schema)
        except Tenant.DoesNotExist:
            webhook_logger.warning("PhonePe webhook: invalid tenant %s", tenant_schema)
            return Response({'error': 'Service unavailable'}, status=503)

        salt_key = TenantSettings.get(tenant, 'phonepe_salt_key', '')
        salt_index = TenantSettings.get(tenant, 'phonepe_salt_index', '1')
        if not salt_key:
            webhook_logger.warning("PhonePe webhook: salt_key not configured for tenant %s", tenant_schema)
            return Response({'error': 'Service unavailable'}, status=503)

        x_verify = request.headers.get('X-VERIFY', '')
        if not x_verify:
            webhook_logger.warning("PhonePe webhook: missing X-VERIFY for tenant %s", tenant_schema)
            return Response({'error': 'Unauthorized'}, status=401)

        try:
            body = request.data
            encoded_response = body.get('response', '')
            if not encoded_response:
                webhook_logger.warning("PhonePe webhook: missing response field for tenant %s", tenant_schema)
                return Response({'error': 'Invalid payload'}, status=400)

            decoded = base64.b64decode(encoded_response).decode('utf-8')
            event = json.loads(decoded)
        except Exception:
            webhook_logger.warning("PhonePe webhook: payload parse error for tenant %s", tenant_schema)
            return Response({'error': 'Invalid payload'}, status=400)

        payload_str = encoded_response + "/pg/v1/status" + salt_key
        computed = hashlib.sha256(payload_str.encode()).hexdigest()
        expected = f"{computed}###{salt_index}"
        if not hmac.compare_digest(expected, x_verify):
            webhook_logger.warning("PhonePe webhook: invalid X-VERIFY for tenant %s", tenant_schema)
            return Response({'error': 'Unauthorized'}, status=401)

        from apps.nexus_payments.tasks import process_phonepe_webhook
        process_phonepe_webhook.delay(tenant_id=str(tenant.id), event=event)
        return Response({'success': True}, status=200)


# ─────────────────────────────────────────────────────────────────────────── #
# Razorpay: create-order, verify, idempotent webhook, refund                  #
# Closes FIN-080–085, RET-030                                                 #
# ─────────────────────────────────────────────────────────────────────────── #


class RazorpayCreateOrderView(APIView):
    """
    POST /api/payments/razorpay/create-order/

    Body: { order_id, amount_paise, currency, receipt, notes }
    Returns: { razorpay_order_id, amount_paise, currency, key_id }
    """
    permission_classes = [IsNexusAuthenticated]

    def post(self, request):
        data = request.data
        amount_paise = data.get('amount_paise')
        if not amount_paise or int(amount_paise) <= 0:
            return Response(
                {'error': {'code': 'INVALID_AMOUNT', 'message': 'amount_paise must be a positive integer'}},
                status=http_status.HTTP_400_BAD_REQUEST,
            )

        tenant = request.nexus_tenant

        try:
            from apps.nexus_payments.providers.razorpay_provider import RazorpayProvider
            provider = RazorpayProvider(tenant)
        except ValueError as exc:
            return Response(
                {'error': {'code': 'GATEWAY_NOT_CONFIGURED', 'message': str(exc)}},
                status=http_status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        receipt = data.get('receipt') or str(data.get('order_id', ''))[:40] or None
        result = provider.create_order(
            amount_paise=int(amount_paise),
            currency=data.get('currency', 'INR'),
            receipt=receipt,
            notes=data.get('notes'),
        )

        if not result.success:
            webhook_logger.error('Razorpay create_order failed: %s', result.error)
            return Response(
                {'error': {'code': 'GATEWAY_ERROR', 'message': result.error}},
                status=http_status.HTTP_502_BAD_GATEWAY,
            )

        # Store Razorpay order_id on the Payment record (INITIATED state)
        nexus_order_id = data.get('order_id')
        payment = Payment.objects.create(
            tenant=tenant,
            order_id=nexus_order_id,
            amount_paise=result.amount_paise,
            currency=result.currency,
            method=data.get('method', 'CARD'),
            gateway='RAZORPAY',
            gateway_ref=result.order_id,
            status='INITIATED',
            created_by=request.user,
        )

        # Fetch key_id for Checkout.js
        try:
            from apps.nexus_core.models import TenantSettings
            key_id = TenantSettings.get(tenant, 'razorpay_key_id', '')
        except Exception:
            key_id = ''

        return Response({
            'payment_id': str(payment.id),
            'razorpay_order_id': result.order_id,
            'amount_paise': result.amount_paise,
            'currency': result.currency,
            'key_id': key_id,
        }, status=http_status.HTTP_201_CREATED)


class RazorpayVerifyView(APIView):
    """
    POST /api/payments/razorpay/verify/

    Called after Razorpay Checkout.js success on the frontend.
    Body: { razorpay_order_id, razorpay_payment_id, razorpay_signature }
    Verifies HMAC, marks Payment as CAPTURED.
    """
    permission_classes = [IsNexusAuthenticated]

    def post(self, request):
        data = request.data
        order_id = data.get('razorpay_order_id', '')
        payment_id = data.get('razorpay_payment_id', '')
        signature = data.get('razorpay_signature', '')

        if not all([order_id, payment_id, signature]):
            return Response(
                {'error': {'code': 'MISSING_FIELDS',
                           'message': 'razorpay_order_id, razorpay_payment_id, razorpay_signature required'}},
                status=http_status.HTTP_400_BAD_REQUEST,
            )

        tenant = request.nexus_tenant

        # Razorpay checkout signature: HMAC-SHA256 of "<order_id>|<payment_id>"
        try:
            from apps.nexus_core.models import TenantSettings
            key_secret = TenantSettings.get(tenant, 'razorpay_key_secret', '')
        except Exception:
            key_secret = ''

        if not key_secret:
            return Response(
                {'error': {'code': 'GATEWAY_NOT_CONFIGURED', 'message': 'Razorpay key_secret missing'}},
                status=http_status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        message = f'{order_id}|{payment_id}'.encode('utf-8')
        expected = hmac.new(key_secret.encode('utf-8'), message, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, signature):
            webhook_logger.warning(
                'Razorpay verify: invalid signature for order %s / payment %s',
                order_id, payment_id,
            )
            return Response(
                {'error': {'code': 'INVALID_SIGNATURE', 'message': 'Signature verification failed'}},
                status=http_status.HTTP_401_UNAUTHORIZED,
            )

        # Find or update the Payment
        payment = Payment.objects.filter(
            tenant=tenant, gateway_ref=order_id,
        ).first()

        if not payment:
            return Response(
                {'error': {'code': 'PAYMENT_NOT_FOUND', 'message': 'No payment found for this order'}},
                status=http_status.HTTP_404_NOT_FOUND,
            )

        if payment.status != 'CAPTURED':
            payment.status = 'CAPTURED'
            payment.gateway_ref = payment_id  # switch from order_id to payment_id
            payment.captured_at = timezone.now()
            payment.save(update_fields=['status', 'gateway_ref', 'captured_at', 'updated_at'])

            # Update order payment_status
            if payment.order_id:
                try:
                    from apps.nexus_orders.models import Order
                    order = Order.objects.filter(
                        tenant=tenant, id=str(payment.order_id),
                    ).first()
                    if order:
                        order.payment_status = 'PAID'
                        order.save(update_fields=['payment_status', 'updated_at'])
                except Exception as exc:
                    webhook_logger.error('Could not update order payment_status: %s', exc)

        return Response({'status': 'CAPTURED', 'payment_id': str(payment.id)})


class RazorpayNewWebhookView(APIView):
    """
    POST /api/payments/razorpay/webhook/

    Idempotent via event.id (stored in Payment.webhook_payload or a dedicated
    WebhookEvent cache). HMAC-SHA256 verified.

    Handles: payment.captured, payment.failed, refund.processed
    Fail-closed: missing tenant/credentials returns 503, invalid signature returns 401.
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        tenant_schema = request.headers.get('X-Nexus-Tenant', '')
        if not tenant_schema:
            webhook_logger.warning('Razorpay new webhook: missing X-Nexus-Tenant header')
            return Response({'error': 'Service unavailable'}, status=503)

        try:
            from apps.nexus_core.models import Tenant
            tenant = Tenant.objects.get(schema_name=tenant_schema)
        except Tenant.DoesNotExist:
            webhook_logger.warning('Razorpay new webhook: invalid tenant %s', tenant_schema)
            return Response({'error': 'Service unavailable'}, status=503)

        raw_body = request.body
        signature = request.headers.get('X-Razorpay-Signature', '')

        # Verify HMAC - try to initialize provider first (raises ValueError if not configured = 503)
        try:
            from apps.nexus_payments.providers.razorpay_provider import RazorpayProvider
            provider = RazorpayProvider(tenant)
        except ValueError:
            webhook_logger.warning('Razorpay new webhook: credentials not configured for tenant %s', tenant_schema)
            return Response({'error': 'Service unavailable'}, status=503)

        # Now check for missing signature (after confirming credentials exist)
        if not signature:
            webhook_logger.warning('Razorpay new webhook: missing signature for tenant %s', tenant_schema)
            return Response({'error': 'Unauthorized'}, status=401)

        if not provider.verify_webhook(raw_body, signature):
            webhook_logger.warning(
                'Razorpay new webhook: invalid signature for tenant %s', tenant_schema
            )
            return Response({'error': 'Unauthorized'}, status=401)

        try:
            event = json.loads(raw_body)
        except json.JSONDecodeError:
            webhook_logger.warning('Razorpay new webhook: invalid JSON for tenant %s', tenant_schema)
            return Response({'error': 'Invalid JSON'}, status=400)

        event_id = event.get('id', '')
        event_type = event.get('event', '')

        # Idempotency: skip if this event_id was already processed
        if event_id:
            already_processed = Payment.objects.filter(
                tenant=tenant,
                webhook_payload__id=event_id,
            ).exists()
            if already_processed:
                webhook_logger.info(
                    'Razorpay webhook idempotency hit for event %s', event_id
                )
                return Response({'status': 'already_processed'}, status=200)

        from apps.nexus_payments.tasks import process_razorpay_webhook
        process_razorpay_webhook.delay(
            tenant_id=str(tenant.id),
            event_type=event_type,
            payload=event,
        )
        return Response({'status': 'received'}, status=200)


class PaymentRefundView(APIView):
    """
    POST /api/payments/{id}/refund/

    Body: { amount_paise (optional for partial), reason, notes }
    Initiates refund via provider, creates Refund record, creates CreditNote.
    """
    permission_classes = [IsFinanceOrAbove]

    def post(self, request, pk):
        tenant = request.nexus_tenant

        requested_amount = request.data.get('amount_paise')
        if requested_amount is not None:
            requested_amount = int(requested_amount)
            if requested_amount <= 0:
                return Response(
                    {'error': {'code': 'INVALID_AMOUNT', 'message': 'amount_paise must be positive'}},
                    status=http_status.HTTP_400_BAD_REQUEST,
                )

        reason = request.data.get('reason', 'RETURN')
        notes = request.data.get('notes')

        with transaction.atomic():
            try:
                payment = Payment.objects.select_for_update().get(id=pk, tenant=tenant)
            except Payment.DoesNotExist:
                return Response(
                    {'error': {'code': 'PAYMENT_NOT_FOUND', 'message': 'Payment not found'}},
                    status=http_status.HTTP_404_NOT_FOUND,
                )

            if payment.status not in ('CAPTURED', 'PAID'):
                return Response(
                    {'error': {
                        'code': 'PAYMENT_NOT_REFUNDABLE',
                        'message': f'Payment is in state {payment.status} — must be CAPTURED or PAID to refund',
                    }},
                    status=http_status.HTTP_400_BAD_REQUEST,
                )

            # Validate refund amount doesn't exceed payment (under row lock)
            existing_refunded = payment.refunds.filter(
                status__in=('INITIATED', 'PROCESSING', 'COMPLETED')
            ).aggregate(total=models.Sum('amount_paise'))['total'] or 0
            max_refundable = payment.amount_paise - existing_refunded

            if requested_amount is not None and requested_amount > max_refundable:
                return Response(
                    {'error': {
                        'code': 'REFUND_EXCEEDS_AVAILABLE',
                        'message': 'Refund amount exceeds available balance',
                        'max_refundable_paise': max_refundable,
                    }},
                    status=http_status.HTTP_400_BAD_REQUEST,
                )

            refund_amount = requested_amount or max_refundable

            # Create Refund record inside the lock
            refund = Refund.objects.create(
                tenant=tenant,
                payment=payment,
                amount_paise=refund_amount,
                reason=reason,
                status='INITIATED',
                created_by=request.user,
            )

        # Dispatch Celery task for provider call + credit note creation
        from apps.nexus_payments.tasks import process_payment_refund
        process_payment_refund.delay(
            refund_id=str(refund.id),
            notes=notes,
        )

        return Response({
            'refund_id': str(refund.id),
            'amount_paise': refund.amount_paise,
            'status': refund.status,
        }, status=http_status.HTTP_202_ACCEPTED)
