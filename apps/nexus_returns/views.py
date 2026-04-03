from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.permissions import IsNexusAuthenticated, IsOpsManagerOrAbove

from .models import Return, ReturnLineItem, ReturnShipment
from .serializers import (
    ReturnCreateSerializer,
    ReturnListSerializer,
    ReturnSerializer,
    ReturnShipmentSerializer,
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

        return_req = Return.objects.create(
            tenant=request.nexus_tenant,
            order=order,
            customer=order.customer,
            reason=serializer.validated_data['reason'],
            reason_detail=serializer.validated_data.get('reason_detail', ''),
            images_json=serializer.validated_data.get('images_json', []),
            status='REQUESTED',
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


class ReturnShipmentViewSet(viewsets.ModelViewSet):
    serializer_class = ReturnShipmentSerializer
    permission_classes = [IsOpsManagerOrAbove]
    filterset_fields = ['return_request']

    def get_queryset(self):
        return ReturnShipment.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)
