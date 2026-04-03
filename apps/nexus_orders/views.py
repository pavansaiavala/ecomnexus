import json
import logging

from django.db.models import Sum
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.nexus_core.models import Tenant
from apps.nexus_core.permissions import IsNexusAuthenticated
from apps.nexus_orders.models import (
    CancellationReason,
    Order,
    OrderChannel,
    OrderNote,
    OrderStatus,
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
)
from apps.nexus_orders.services.checkout_intelligence import (
    CheckoutIntelligence,
    InvalidCheckoutToken,
)
from apps.nexus_orders.services.status_engine import InvalidStatusTransition

logger = logging.getLogger(__name__)


class OrderViewSet(viewsets.ModelViewSet):
    permission_classes = [IsNexusAuthenticated]
    filterset_fields = ['status', 'channel', 'payment_method',
                        'payment_status', 'is_cod', 'fulfilment_type']
    search_fields = ['order_number', 'customer__phone',
                     'customer__email', 'external_order_id']
    ordering_fields = ['created_at', 'grand_total_paise', 'status']
    ordering = ['-created_at']

    def get_queryset(self):
        from apps.nexus_orders.managers import OrderManager
        qs = Order.objects.self_ship()
        # Filter by view type
        view_param = self.request.query_params.get('view', 'all')
        if view_param == 'ongoing':
            return Order.objects.ongoing()
        elif view_param == 'dispatch':
            return Order.objects.pending_dispatch()
        elif view_param == 'transit':
            return Order.objects.in_transit()
        elif view_param == 'completed':
            return Order.objects.completed()
        elif view_param == 'high_risk':
            return Order.objects.high_risk()
        elif view_param == 'cod':
            return Order.objects.cod_orders()
        return qs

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
        orders = Order.objects.filter(id__in=order_ids)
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
    Receives marketplace order webhooks.
    Dispatches async ingest task.
    """
    permission_classes = [AllowAny]
    authentication_classes = []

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
