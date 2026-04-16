from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.permissions import IsNexusAuthenticated, IsOpsManagerOrAbove

from .models import Return, ReturnLineItem, ReturnShipment, ReturnPolicy, ReturnExchange
from .serializers import (
    ReturnCreateSerializer,
    ReturnListSerializer,
    ReturnSerializer,
    ReturnShipmentSerializer,
    ReturnPolicySerializer,
    ReturnExchangeSerializer,
)


class ReturnViewSet(viewsets.ModelViewSet):
    serializer_class = ReturnSerializer
    filterset_fields = ['status', 'reason', 'order']
    search_fields = ['order__order_number']
    ordering_fields = ['created_at', 'status']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return Return.objects.filter(tenant=self.request.nexus_tenant)

    def get_serializer_class(self):
        if self.action == 'list':
            return ReturnListSerializer
        return ReturnSerializer

    def create(self, request, *args, **kwargs):
        serializer = ReturnCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        from apps.nexus_orders.models import Order
        order = Order.objects.get(
            id=serializer.validated_data['order_id'],
            tenant=request.nexus_tenant,
        )

        # Eligibility check
        from apps.nexus_returns.services.eligibility_service import EligibilityService, ReturnIneligibleError
        try:
            policy = EligibilityService.check(
                order=order,
                reason=serializer.validated_data['reason'],
                line_items=serializer.validated_data.get('line_items', []),
            )
        except ReturnIneligibleError as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)

        auto_approve = EligibilityService.should_auto_approve(order, policy)
        return_status = 'APPROVED' if auto_approve else 'REQUESTED'

        return_req = Return.objects.create(
            tenant=request.nexus_tenant,
            order=order,
            customer=order.customer,
            reason=serializer.validated_data['reason'],
            reason_detail=serializer.validated_data.get('reason_detail', ''),
            images_json=serializer.validated_data.get('images_json', []),
            status=return_status,
            return_policy_id=policy.id if policy and policy.id else None,
            created_by=request.user,
        )

        # Create line items
        for item_data in serializer.validated_data.get('line_items', []):
            ReturnLineItem.objects.create(
                tenant=request.nexus_tenant,
                return_request=return_req,
                order_line_item_id=item_data['order_line_item_id'],
                quantity=item_data.get('quantity', 1),
                reason=item_data.get('reason', ''),
            )

        # Trigger AI analysis
        from apps.nexus_returns.tasks import analyse_return
        analyse_return.delay(str(return_req.id))

        return Response(ReturnSerializer(return_req).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='approve')
    def approve(self, request, pk=None):
        ret = self.get_object()
        ret.status = 'APPROVED'
        ret.approved_by = request.user
        refund = request.data.get('refund_amount_paise')
        if refund is not None:
            ret.refund_amount_paise = int(refund)
        ret.save(update_fields=['status', 'approved_by', 'refund_amount_paise', 'updated_at'])
        return Response(ReturnSerializer(ret).data)

    @action(detail=True, methods=['post'], url_path='reject')
    def reject(self, request, pk=None):
        ret = self.get_object()
        ret.status = 'REJECTED'
        ret.save(update_fields=['status', 'updated_at'])
        return Response(ReturnSerializer(ret).data)

    @action(detail=True, methods=['post'], url_path='qc-pass')
    def qc_pass(self, request, pk=None):
        ret = self.get_object()
        ret.status = 'QC_PASS'
        ret.qc_result = 'PASS'
        ret.qc_notes = request.data.get('notes', '')
        ret.qc_photos_json = request.data.get('photos', [])
        ret.qc_completed_by = request.user
        ret.save()

        # Trigger refund and inventory restock
        from apps.nexus_returns.tasks import process_qc_pass
        process_qc_pass.delay(str(ret.id))

        return Response(ReturnSerializer(ret).data)

    @action(detail=True, methods=['post'], url_path='qc-fail')
    def qc_fail(self, request, pk=None):
        ret = self.get_object()
        ret.status = 'QC_FAIL'
        ret.qc_result = 'FAIL'
        ret.qc_notes = request.data.get('notes', '')
        ret.qc_photos_json = request.data.get('photos', [])
        ret.qc_completed_by = request.user
        ret.save()
        return Response(ReturnSerializer(ret).data)

    @action(detail=True, methods=['post'], url_path='generate-label')
    def generate_label(self, request, pk=None):
        """POST /api/returns/:id/generate-label/ — schedule reverse pickup label."""
        ret = self.get_object()
        if ret.status != 'APPROVED':
            return Response({'error': 'Return must be APPROVED to generate label'}, status=400)
        from apps.nexus_returns.tasks import generate_return_label
        generate_return_label.delay(str(ret.id))
        return Response({'status': 'LABEL_GENERATION_QUEUED'})

    @action(detail=True, methods=['post'], url_path='receive')
    def receive_at_warehouse(self, request, pk=None):
        """POST /api/returns/:id/receive/ — mark package received at warehouse."""
        ret = self.get_object()
        from apps.nexus_returns.services.return_service import ReturnService
        updated = ReturnService.receive_package(str(ret.id), received_by=request.user)
        return Response({'status': updated.status})

    @action(detail=True, methods=['post'], url_path='qc-grade')
    def qc_grade(self, request, pk=None):
        """POST /api/returns/:id/qc-grade/ — body: {result, grade, notes, photos}"""
        ret = self.get_object()
        result = request.data.get('result', 'PASS')
        grade = request.data.get('grade', 'A')
        from apps.nexus_returns.services.return_service import ReturnService
        try:
            updated = ReturnService.complete_qc(
                return_id=str(ret.id),
                result=result, grade=grade,
                notes=request.data.get('notes', ''),
                photos=request.data.get('photos', []),
                inspector=request.user,
            )
            return Response({'status': updated.status, 'qc_grade': updated.qc_grade,
                             'refund_amount_paise': updated.refund_amount_paise})
        except ValueError as e:
            return Response({'error': str(e)}, status=400)

    @action(detail=False, methods=['get'], url_path='analytics')
    def analytics(self, request):
        """GET /api/returns/analytics/ — aggregate return stats."""
        from django.db.models import Count, Avg, Sum
        from apps.nexus_returns.models import Return
        qs = Return.objects.filter(tenant=request.nexus_tenant)
        stats = {
            'total_returns': qs.count(),
            'active_returns': qs.filter(status__in=['REQUESTED','APPROVED','LABEL_GENERATED','PICKED_UP','IN_TRANSIT','RECEIVED','QC_IN_PROGRESS']).count(),
            'pending_qc': qs.filter(status__in=['RECEIVED', 'QC_IN_PROGRESS']).count(),
            'refunded_mtd': qs.filter(status='REFUNDED').aggregate(total=Sum('refund_amount_paise'))['total'] or 0,
            'damage_rate_pct': round(
                qs.filter(qc_grade='C').count() / max(qs.filter(qc_grade__in=['A','B','C']).count(), 1) * 100, 1
            ),
            'reasons_breakdown': dict(qs.values('reason').annotate(count=Count('id')).values_list('reason', 'count')),
        }
        return Response(stats)


class ReturnShipmentViewSet(viewsets.ModelViewSet):
    serializer_class = ReturnShipmentSerializer
    permission_classes = [IsOpsManagerOrAbove]
    filterset_fields = ['return_request']

    def get_queryset(self):
        return ReturnShipment.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class ReturnPolicyViewSet(viewsets.ModelViewSet):
    permission_classes = [IsOpsManagerOrAbove]
    serializer_class = ReturnPolicySerializer

    def get_queryset(self):
        return ReturnPolicy.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class ReturnExchangeViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [IsNexusAuthenticated]
    serializer_class = ReturnExchangeSerializer
    filterset_fields = ['status']

    def get_queryset(self):
        return ReturnExchange.objects.filter(tenant=self.request.nexus_tenant)
