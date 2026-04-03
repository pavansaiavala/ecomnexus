import hashlib
import hmac
import json
import logging

from rest_framework import viewsets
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
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        tenant_schema = request.headers.get('X-Nexus-Tenant', '')
        if not tenant_schema:
            return Response({'error': 'Missing tenant'}, status=400)

        try:
            from apps.nexus_core.models import Tenant, TenantSettings
            tenant = Tenant.objects.get(schema_name=tenant_schema)
        except Tenant.DoesNotExist:
            return Response({'error': 'Invalid tenant'}, status=404)

        webhook_secret = TenantSettings.get(tenant, 'razorpay_webhook_secret', '')
        if not webhook_secret:
            webhook_logger.error("Razorpay webhook secret not configured for %s", tenant_schema)
            return Response({'error': 'Webhook not configured'}, status=500)

        signature = request.headers.get('X-Razorpay-Signature', '')
        raw_body = request.body
        expected = hmac.new(
            webhook_secret.encode('utf-8'), raw_body, hashlib.sha256
        ).hexdigest()

        if not hmac.compare_digest(expected, signature):
            webhook_logger.warning("Invalid Razorpay webhook signature for %s", tenant_schema)
            return Response({'error': 'Invalid signature'}, status=400)

        try:
            event = json.loads(raw_body)
        except json.JSONDecodeError:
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
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        tenant_schema = request.headers.get('X-Nexus-Tenant', '')
        try:
            from apps.nexus_core.models import Tenant, TenantSettings
            tenant = Tenant.objects.get(schema_name=tenant_schema)
        except Tenant.DoesNotExist:
            return Response({'error': 'Invalid tenant'}, status=404)

        timestamp = request.headers.get('x-webhook-timestamp', '')
        signature = request.headers.get('x-webhook-signature', '')
        raw_body = request.body
        secret = TenantSettings.get(tenant, 'cashfree_webhook_secret', '')

        if secret and signature:
            message = timestamp.encode() + raw_body
            expected = hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()
            if not hmac.compare_digest(expected, signature):
                return Response({'error': 'Invalid signature'}, status=400)

        try:
            event = json.loads(raw_body)
        except json.JSONDecodeError:
            return Response({'error': 'Invalid JSON'}, status=400)

        from apps.nexus_payments.tasks import process_cashfree_webhook
        process_cashfree_webhook.delay(
            tenant_id=str(tenant.id),
            event_type=event.get('type', ''),
            payload=event,
        )
        return Response({'status': 'received'})


class PhonePeWebhookView(APIView):
    """
    POST /api/payments/webhooks/phonepe/
    Receives PhonePe payment status callbacks.
    X-VERIFY = SHA256(base64_payload + "/pg/v1/status" + salt_key) + "###" + salt_index
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        import base64

        tenant_schema = request.headers.get('X-Nexus-Tenant', '')
        try:
            from apps.nexus_core.models import Tenant, TenantSettings
            tenant = Tenant.objects.get(schema_name=tenant_schema)
        except Tenant.DoesNotExist:
            return Response({'error': 'Invalid tenant'}, status=404)

        try:
            body = request.data
            encoded_response = body.get('response', '')
            if not encoded_response:
                return Response({'error': 'Missing response'}, status=400)

            decoded = base64.b64decode(encoded_response).decode('utf-8')
            event = json.loads(decoded)
        except Exception as e:
            webhook_logger.error("PhonePe webhook parse error: %s", e)
            return Response({'error': 'Invalid payload'}, status=400)

        x_verify = request.headers.get('X-VERIFY', '')
        salt_key = TenantSettings.get(tenant, 'phonepe_salt_key', '')
        salt_index = TenantSettings.get(tenant, 'phonepe_salt_index', '1')

        if salt_key and x_verify:
            payload_str = encoded_response + "/pg/v1/status" + salt_key
            computed = hashlib.sha256(payload_str.encode()).hexdigest()
            expected = f"{computed}###{salt_index}"
            if not hmac.compare_digest(expected, x_verify):
                webhook_logger.warning("Invalid PhonePe X-VERIFY for %s", tenant_schema)
                return Response({'error': 'Invalid signature'}, status=400)

        from apps.nexus_payments.tasks import process_phonepe_webhook
        process_phonepe_webhook.delay(tenant_id=str(tenant.id), event=event)
        return Response({'success': True})
