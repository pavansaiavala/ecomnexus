import json
import logging

from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.nexus_core.models import Tenant
from apps.nexus_core.permissions import IsNexusAuthenticated, TenantScopedMixin
from apps.nexus_orders.models import (
    CancellationReason,
    Order,
    OrderNote,
    OrderStatus,
    RTORecord,
)
from apps.nexus_orders.serializers import (
    BulkOperationSerializer,
    CheckoutAssessSerializer,
    DashboardStatsSerializer,
    OrderCreateSerializer,
    OrderDetailSerializer,
    OrderListSerializer,
    OrderNoteSerializer,
    TransitionOrderSerializer,
    SLAAlertSerializer,
    OrderPrioritySerializer,
    CancellationPolicySerializer,
)
from apps.nexus_orders.services.checkout_intelligence import (
    CheckoutIntelligence,
)
from apps.nexus_orders.services.status_engine import InvalidStatusTransition

logger = logging.getLogger(__name__)


class OrderViewSet(TenantScopedMixin, viewsets.ModelViewSet):
    permission_classes = [IsNexusAuthenticated]
    throttle_scope = 'order_create'
    filterset_fields = ['status', 'channel', 'payment_method',
                        'payment_status', 'is_cod', 'fulfilment_type']
    search_fields = ['order_number', 'customer__phone',
                     'customer__email', 'external_order_id']
    ordering_fields = ['created_at', 'grand_total_paise', 'status']
    ordering = ['-created_at']

    def get_queryset(self):
        tenant = getattr(self.request, 'nexus_tenant', None)
        if tenant is None:
            return Order.objects.none()
        base = Order.objects.select_related('customer')
        # Filter by view type
        view_param = self.request.query_params.get('view', 'all')
        if view_param == 'ongoing':
            return base.ongoing().filter(tenant=tenant)
        elif view_param == 'dispatch':
            return base.pending_dispatch().filter(tenant=tenant)
        elif view_param == 'transit':
            return base.in_transit().filter(tenant=tenant)
        elif view_param == 'completed':
            return base.completed().filter(tenant=tenant)
        elif view_param == 'high_risk':
            return base.high_risk().filter(tenant=tenant)
        elif view_param == 'cod':
            return base.cod_orders().filter(tenant=tenant)
        return base.self_ship().filter(tenant=tenant)

    def get_serializer_class(self):
        if self.action == 'list':
            return OrderListSerializer
        if self.action == 'create':
            return OrderCreateSerializer
        return OrderDetailSerializer

    @action(detail=True, methods=['post'])
    def transition(self, request, pk=None):
        """POST /api/orders/{id}/transition/"""
        order = self.get_object()
        serializer = TransitionOrderSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            history = order.transition_to(
                new_status=serializer.validated_data['new_status'],
                changed_by=request.user,
                reason=serializer.validated_data.get('reason', ''),
            )
            return Response({
                'status': 'transitioned',
                'order_number': order.order_number,
                'new_status': order.status,
                'history_id': str(history.id),
            })
        except InvalidStatusTransition as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        """POST /api/orders/{id}/cancel/"""
        order = self.get_object()
        if not order.is_cancellable:
            return Response(
                {'error': f'Cannot cancel order in {order.status} status'},
                status=status.HTTP_400_BAD_REQUEST
            )
        reason = request.data.get('reason', CancellationReason.OPERATOR_CANCEL)
        order.cancellation_reason = reason
        order.save(update_fields=['cancellation_reason'])
        order.transition_to(
            OrderStatus.CANCELLED,
            changed_by=request.user,
            reason=reason,
        )
        return Response({'status': 'cancelled'})

    @action(detail=True, methods=['post'])
    def add_note(self, request, pk=None):
        """POST /api/orders/{id}/add-note/"""
        order = self.get_object()
        note = OrderNote.objects.create(
            tenant=order.tenant,
            order=order,
            note=request.data.get('note', ''),
            is_pinned=request.data.get('is_pinned', False),
            added_by=request.user,
        )
        return Response(OrderNoteSerializer(note).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['get'])
    def stats(self, request):
        """GET /api/orders/stats/ — dashboard stats"""
        today = timezone.now().date()

        # Today's stats
        today_orders = Order.objects.created_today()
        today_order_count = today_orders.count()
        today_revenue_paise = Order.objects.revenue_today()

        # Dashboard counts
        ongoing_order_count = Order.objects.ongoing().count()
        pending_dispatch_count = Order.objects.pending_dispatch().count()
        in_transit_count = Order.objects.in_transit().count()
        high_risk_count = Order.objects.high_risk().count()
        cod_pending_count = Order.objects.cod_orders().count()

        data = {
            'today_order_count': today_order_count,
            'today_revenue_rupees': today_revenue_paise / 100,
            'ongoing_order_count': ongoing_order_count,
            'pending_dispatch_count': pending_dispatch_count,
            'in_transit_count': in_transit_count,
            'high_risk_count': high_risk_count,
            'cod_pending_count': cod_pending_count,
        }
        serializer = DashboardStatsSerializer(data)
        return Response(serializer.data)

    @action(detail=False, methods=['post'])
    def bulk_action(self, request):
        """POST /api/orders/bulk-action/"""
        serializer = BulkOperationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        operation_type = serializer.validated_data['operation_type']
        order_ids = serializer.validated_data['order_ids']

        # Get order numbers for display
        orders = Order.objects.filter(id__in=order_ids, tenant=request.tenant)
        order_numbers = [o.order_number for o in orders]

        # Create bulk operation record
        bulk_op = serializer.save(
            tenant=request.tenant,
            initiated_by=request.user,
            total_count=len(order_ids),
            order_ids=order_ids,
            order_numbers=order_numbers,
        )

        # Dispatch bulk Celery task
        from apps.nexus_orders.tasks import bulk_operation_task
        bulk_operation_task.delay(str(bulk_op.id))

        return Response({
            'bulk_operation_id': str(bulk_op.id),
            'status': 'queued',
            'total_count': bulk_op.total_count,
        })

    # ── Phase 5: Cancellation, Priority, SLA Actions ────────────────

    @action(detail=True, methods=['post'])
    def approve_cancel(self, request, pk=None):
        """POST /api/orders/{id}/approve-cancel/ — Manager approves pending cancellation."""
        from apps.nexus_orders.services.cancellation_service import CancellationService
        order = self.get_object()

        result_code, message = CancellationService.approve_cancellation(
            order, approved_by=request.user
        )
        return Response({
            'result': result_code,
            'message': message,
            'order_number': order.order_number,
        })

    @action(detail=True, methods=['patch'])
    def set_priority(self, request, pk=None):
        """PATCH /api/orders/{id}/set-priority/ — Update order priority."""
        serializer = OrderPrioritySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        order = self.get_object()
        order.priority = serializer.validated_data['priority']
        order.save(update_fields=['priority', 'updated_at'])

        return Response({
            'success': True,
            'order_number': order.order_number,
            'priority': order.priority,
        })

    @action(detail=False, methods=['get'], url_path='sla-alerts')
    def sla_alerts(self, request):
        """GET /api/orders/sla-alerts/ — Get orders with approaching SLA deadlines."""
        from apps.nexus_orders.services.sla_service import SLAService

        approaching_order_ids = SLAService.get_approaching_orders(
            request.nexus_tenant, lookahead_minutes=30
        )

        orders = Order.objects.filter(
            tenant=request.nexus_tenant,
            id__in=approaching_order_ids
        )

        alerts = []
        now = timezone.now()
        for order in orders:
            time_remaining = (order.sla_ship_deadline - now).total_seconds() / 60
            severity = 'CRITICAL' if time_remaining < 5 else 'HIGH' if time_remaining < 15 else 'MEDIUM'

            alerts.append({
                'order_id': str(order.id),
                'order_number': order.order_number,
                'status': order.status,
                'sla_ship_deadline': order.sla_ship_deadline,
                'sla_deliver_deadline': order.sla_deliver_deadline,
                'time_remaining_minutes': int(time_remaining),
                'breach_severity': severity,
            })

        return Response({'alerts': alerts})


class CheckoutAssessView(APIView):
    """
    POST /api/checkout/assess/
    Called by storefronts before creating an order.
    Returns checkout_token + COD decision + risk score.
    Can be called without authentication (storefront facing).
    Authentication: API key (from TenantSettings 'checkout_api_key')
    """
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = CheckoutAssessSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        # Get tenant from header
        tenant_header = request.headers.get('X-Nexus-Tenant')
        if not tenant_header:
            return Response(
                {'error': 'X-Nexus-Tenant header required'},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            tenant = Tenant.objects.get(schema_name=tenant_header)
        except Tenant.DoesNotExist:
            return Response(
                {'error': 'Invalid tenant'},
                status=status.HTTP_404_NOT_FOUND
            )

        # Validate checkout API key — prevents unauthenticated access to fraud signals
        from apps.nexus_core.models import TenantSettings
        checkout_api_key = TenantSettings.get(tenant, 'checkout_api_key', '')
        request_api_key = request.headers.get('X-Checkout-Key', '')
        if checkout_api_key and request_api_key != checkout_api_key:
            return Response(
                {'error': 'Invalid or missing checkout API key'},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Get or create customer
        from apps.nexus_customers.models import Customer
        customer = None
        phone = serializer.validated_data.get('customer_phone')
        if phone:
            customer, _ = Customer.objects.get_or_create(
                tenant=tenant,
                phone=phone,
                defaults={'name': '', 'source_channel': 'WEBSITE'}
            )

        cart_items = serializer.validated_data['cart_items']
        pincode = serializer.validated_data['pincode']
        payment_method = serializer.validated_data['payment_method']
        order_value_paise = serializer.validated_data['order_value_paise']

        result = CheckoutIntelligence.assess(
            tenant=tenant,
            customer=customer,
            cart_items=cart_items,
            pincode=pincode,
            payment_method=payment_method,
            order_value_paise=order_value_paise,
        )

        return Response(result)


class WooCommerceWebhookView(APIView):
    """
    POST /api/orders/webhooks/woocommerce/
    WC sends to this endpoint on order.created event.
    Verifies HMAC signature. Delegates to WooCommerceIngest.
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        # Get tenant from URL or header
        tenant_header = request.headers.get('X-Nexus-Tenant')
        if not tenant_header:
            return Response(
                {'error': 'X-Nexus-Tenant header required'},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            tenant = Tenant.objects.get(schema_name=tenant_header)
        except Tenant.DoesNotExist:
            return Response(
                {'error': 'Invalid tenant'},
                status=status.HTTP_404_NOT_FOUND
            )

        # Get signature from header
        signature = request.headers.get('X-WC-Webhook-Signature', '')

        # Get raw body
        try:
            raw_body = request.body
            wc_payload = json.loads(raw_body)
        except json.JSONDecodeError:
            return Response(
                {'error': 'Invalid JSON'},
                status=status.HTTP_400_BAD_REQUEST
            )

        from apps.nexus_orders.ingest.woocommerce import WooCommerceIngest
        result = WooCommerceIngest.ingest_order(
            tenant=tenant,
            wc_payload=wc_payload,
            raw_body=raw_body,
            signature=signature,
        )

        if result['success']:
            return Response(result, status=status.HTTP_201_CREATED)
        else:
            return Response(result, status=status.HTTP_400_BAD_REQUEST)


class MarketplaceWebhookView(APIView):
    """
    POST /api/orders/webhooks/marketplace/{platform}/

    HMAC-verified marketplace webhooks. Secret lookup order:
      1. TenantSettings key `marketplace:{platform}:webhook_secret`
      2. settings.NEXUS_MARKETPLACE_WEBHOOK_SECRETS[{PLATFORM}]

    Signature header conventions:
      AMAZON     → X-Amz-Sns-Signature (note: AWS SNS/SQS typically;
                   standard HMAC header fallback for SP-API Notifications)
      FLIPKART   → X-Flipkart-Signature
      MEESHO     → X-Meesho-Signature
      default    → X-Webhook-Signature
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    _PLATFORM_HEADERS = {
        'AMAZON': 'X-Amazon-Signature',
        'AMAZON_SELLER': 'X-Amazon-Signature',
        'AMAZON_FBA': 'X-Amazon-Signature',
        'FLIPKART': 'X-Flipkart-Signature',
        'MEESHO': 'X-Meesho-Signature',
        'MYNTRA': 'X-Myntra-Signature',
        'JIOMART': 'X-JioMart-Signature',
        'SNAPDEAL': 'X-SnapDeal-Signature',
    }

    @classmethod
    def _get_secret(cls, platform: str, tenant) -> str:
        code = (platform or '').upper()
        try:
            from apps.nexus_core.models import TenantSettings
            s = TenantSettings.get(tenant, f'marketplace:{code}:webhook_secret', '')
            if s:
                return s
        except Exception:
            pass
        try:
            from django.conf import settings as dj_settings
            mapping = getattr(dj_settings, 'NEXUS_MARKETPLACE_WEBHOOK_SECRETS', {}) or {}
            return mapping.get(code, '')
        except Exception:
            return ''

    def _verify(self, platform: str, tenant, headers: dict, raw_body: bytes) -> tuple[bool, str]:
        import hmac
        import hashlib
        code = (platform or '').upper()
        secret = self._get_secret(code, tenant)
        if not secret:
            return False, f'No webhook_secret configured for marketplace={code}'
        header_name = self._PLATFORM_HEADERS.get(code, 'X-Webhook-Signature')
        sig = headers.get(header_name) or headers.get('X-Webhook-Signature') or ''
        if not sig:
            return False, f'Missing signature header ({header_name})'
        if '=' in sig and sig.lower().startswith('sha256='):
            sig = sig.split('=', 1)[1]
        expected = hmac.new(
            secret.encode('utf-8'),
            raw_body or b'',
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(sig.encode('utf-8'), expected.encode('utf-8')):
            return False, 'Signature mismatch'
        return True, ''

    def post(self, request, platform):
        # Get tenant from header
        tenant_header = request.headers.get('X-Nexus-Tenant')
        if not tenant_header:
            return Response(
                {'error': 'X-Nexus-Tenant header required'},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            tenant = Tenant.objects.get(schema_name=tenant_header)
        except Tenant.DoesNotExist:
            return Response(
                {'error': 'Invalid tenant'},
                status=status.HTTP_404_NOT_FOUND
            )

        # HMAC verify before doing any work
        ok, reason = self._verify(platform, tenant, dict(request.headers), request.body or b'')
        if not ok:
            import logging as _log
            _log.getLogger('nexus.webhooks').warning(
                'Marketplace webhook rejected: platform=%s tenant=%s reason=%s',
                platform, tenant.pk, reason,
            )
            return Response(
                {'error': {'code': 'SIGNATURE_INVALID', 'message': reason}},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        try:
            payload = request.data
        except Exception:
            return Response(
                {'error': 'Invalid JSON'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Dispatch async task based on platform
        from apps.nexus_orders.tasks import ingest_marketplace_order
        ingest_marketplace_order.delay(
            platform=platform,
            tenant_id=str(tenant.id),
            payload=payload,
        )

        return Response({'status': 'queued'})


# ── Phase 5: Shopify Webhook & Cancellation Policy ─────────────────────


class ShopifyWebhookView(APIView):
    """
    POST /api/orders/webhooks/shopify/
    Shopify sends to this endpoint on order.created event.
    Verifies HMAC-SHA256 signature (BASE64 encoded).
    Delegates to ShopifyIngest.
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        # Get tenant from header
        tenant_header = request.headers.get('X-Nexus-Tenant')
        if not tenant_header:
            return Response(
                {'error': 'X-Nexus-Tenant header required'},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            tenant = Tenant.objects.get(schema_name=tenant_header)
        except Tenant.DoesNotExist:
            return Response(
                {'error': 'Invalid tenant'},
                status=status.HTTP_404_NOT_FOUND
            )

        # Get signature from header (Shopify uses X-Shopify-Hmac-SHA256)
        signature = request.headers.get('X-Shopify-Hmac-SHA256', '')

        # Get raw body
        try:
            raw_body = request.body
            shopify_payload = json.loads(raw_body)
        except json.JSONDecodeError:
            return Response(
                {'error': 'Invalid JSON'},
                status=status.HTTP_400_BAD_REQUEST
            )

        from apps.nexus_orders.ingest.shopify import ShopifyIngest
        result = ShopifyIngest.ingest_order(
            tenant=tenant,
            shopify_payload=shopify_payload,
            raw_body=raw_body,
            signature_b64=signature,
        )

        if result['success']:
            return Response(result, status=status.HTTP_201_CREATED)
        else:
            return Response(result, status=status.HTTP_400_BAD_REQUEST)


class CancellationPolicyViewSet(viewsets.ModelViewSet):
    """ViewSet for CancellationPolicy model."""
    serializer_class = CancellationPolicySerializer
    permission_classes = [IsNexusAuthenticated]

    def get_queryset(self):
        return CancellationPolicy.objects.filter(
            tenant=self.request.nexus_tenant,
            is_deleted=False
        )

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


# ── RTO Management ─────────────────────────────────────────────


class RTORecordViewSet(TenantScopedMixin, viewsets.ModelViewSet):
    """ViewSet for RTORecord model. Manages RTO lifecycle for failed deliveries."""
    permission_classes = [IsNexusAuthenticated]
    ordering = ['-initiated_at']

    def get_serializer_class(self):
        from rest_framework import serializers

        class RTORecordSerializer(serializers.ModelSerializer):
            order_number = serializers.CharField(source='order.order_number', read_only=True)

            class Meta:
                model = RTORecord
                fields = [
                    'id', 'order', 'order_number', 'awb_number', 'carrier_code',
                    'reason', 'reason_detail', 'status', 'initiated_at',
                    'picked_up_at', 'delivered_at', 'restocked_at', 'warehouse_id',
                    'ndr_attempt_count', 'qc_notes', 'refund_issued',
                    'refund_amount_paise', 'created_at', 'updated_at',
                ]
                read_only_fields = ['id', 'initiated_at', 'created_at', 'updated_at']

        return RTORecordSerializer

    def get_queryset(self):
        tenant = getattr(self.request, 'nexus_tenant', None)
        if tenant is None:
            return RTORecord.objects.none()
        qs = RTORecord.objects.select_related('order').filter(
            tenant=tenant, is_deleted=False
        )
        params = self.request.query_params
        if status_filter := params.get('status'):
            qs = qs.filter(status=status_filter)
        if carrier := params.get('carrier_code'):
            qs = qs.filter(carrier_code=carrier)
        if date_from := params.get('date_from'):
            qs = qs.filter(initiated_at__date__gte=date_from)
        if date_to := params.get('date_to'):
            qs = qs.filter(initiated_at__date__lte=date_to)
        return qs.order_by('-initiated_at')

    def perform_create(self, serializer):
        serializer.save(
            tenant=self.request.nexus_tenant,
            created_by=self.request.user,
        )

    @action(detail=True, methods=['post'])
    def update_status(self, request, pk=None):
        """POST /api/v1/rto/{id}/update_status/ — Move RTO to a new status."""
        rto = self.get_object()
        new_status = request.data.get('status')
        if not new_status:
            return Response(
                {'error': 'status is required'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        valid_statuses = [s[0] for s in RTORecord.STATUS_CHOICES]
        if new_status not in valid_statuses:
            return Response(
                {'error': f'Invalid status. Valid choices: {valid_statuses}'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        now = timezone.now()
        update_fields = ['status', 'updated_at']
        rto.status = new_status
        if new_status == 'PICKED_UP' and not rto.picked_up_at:
            rto.picked_up_at = now
            update_fields.append('picked_up_at')
        elif new_status == 'DELIVERED' and not rto.delivered_at:
            rto.delivered_at = now
            update_fields.append('delivered_at')
        elif new_status == 'RESTOCKED' and not rto.restocked_at:
            rto.restocked_at = now
            update_fields.append('restocked_at')
        if notes := request.data.get('notes'):
            rto.qc_notes = notes
            update_fields.append('qc_notes')
        rto.save(update_fields=update_fields)
        return Response({'status': rto.status, 'id': str(rto.id)})

    @action(detail=False, methods=['get'])
    def summary(self, request):
        """GET /api/v1/rto/summary/ — Count of RTOs grouped by status for the tenant."""
        from django.db.models import Count
        tenant = getattr(request, 'nexus_tenant', None)
        if tenant is None:
            return Response({'counts': {}})
        counts = (
            RTORecord.objects.filter(tenant=tenant, is_deleted=False)
            .values('status')
            .annotate(count=Count('id'))
            .order_by('status')
        )
        result = {item['status']: item['count'] for item in counts}
        return Response({'counts': result, 'total': sum(result.values())})
