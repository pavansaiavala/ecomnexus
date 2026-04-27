from rest_framework import serializers as drf_serializers
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.permissions import IsNexusAuthenticated, IsWarehouseOperatorOrAbove

from .models import (
    ChannelInventoryRule,
    DemandForecast,
    InventoryTransaction,
    PlatformInventory,
    PlatformThreshold,
    ReorderRule,
    StockBalance,
    StockBucket,
    StockLedger,
    TransferOrder,
)
from .serializers import (
    ChannelInventoryRuleSerializer,
    InventoryTransactionSerializer,
    PlatformInventorySerializer,
    PlatformThresholdSerializer,
    ReorderRuleSerializer,
    StockAdjustmentSerializer,
    StockBalanceSerializer,
    StockBucketSerializer,
    StockLedgerSerializer,
    TransferOrderSerializer,
)


class StockBucketViewSet(viewsets.ModelViewSet):
    serializer_class = StockBucketSerializer
    filterset_fields = ['warehouse', 'bucket_type', 'product']
    search_fields = ['product__sku']

    def get_permissions(self):
        if self.action in ('list', 'retrieve', 'by_product'):
            return [IsNexusAuthenticated()]
        return [IsWarehouseOperatorOrAbove()]

    def get_queryset(self):
        return StockBucket.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=False, methods=['get'], url_path='by-product')
    def by_product(self, request):
        product_id = request.query_params.get('product_id')
        if not product_id:
            return Response({'error': 'product_id required'}, status=400)
        buckets = self.get_queryset().filter(product_id=product_id)
        return Response(StockBucketSerializer(buckets, many=True).data)


class PlatformInventoryViewSet(viewsets.ModelViewSet):
    serializer_class = PlatformInventorySerializer
    filterset_fields = ['platform', 'product']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsWarehouseOperatorOrAbove()]

    def get_queryset(self):
        return PlatformInventory.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class InventoryTransactionViewSet(viewsets.ModelViewSet):
    serializer_class = InventoryTransactionSerializer
    filterset_fields = ['product', 'reference_type']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsWarehouseOperatorOrAbove()]

    def get_queryset(self):
        return InventoryTransaction.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(
            tenant=self.request.nexus_tenant, created_by=self.request.user
        )


class TransferOrderViewSet(viewsets.ModelViewSet):
    serializer_class = TransferOrderSerializer
    filterset_fields = ['status', 'to_platform']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsWarehouseOperatorOrAbove()]

    def get_queryset(self):
        return TransferOrder.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class PlatformThresholdViewSet(viewsets.ModelViewSet):
    serializer_class = PlatformThresholdSerializer
    filterset_fields = ['platform', 'product']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsWarehouseOperatorOrAbove()]

    def get_queryset(self):
        return PlatformThreshold.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


# ─────────────────────────────────────────────────────────────────────────────
# PHASE 4: New Inventory Schema ViewSets
# ─────────────────────────────────────────────────────────────────────────────


class StockBalanceViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = StockBalanceSerializer
    filterset_fields = ['product', 'warehouse_id']
    search_fields = ['product__sku']
    ordering_fields = ['qty_available', 'qty_on_hand', 'updated_at']
    ordering = ['-updated_at']

    def get_permissions(self):
        return [IsNexusAuthenticated()]

    def get_queryset(self):
        return StockBalance.objects.filter(
            tenant=self.request.nexus_tenant,
        ).select_related('product', 'variant').order_by('-updated_at')


class StockLedgerViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = StockLedgerSerializer
    filterset_fields = ['product', 'warehouse_id', 'movement_type', 'reference_type']
    search_fields = ['reference_id', 'product__sku']
    ordering = ['-created_at']

    def get_permissions(self):
        return [IsNexusAuthenticated()]

    def get_queryset(self):
        qs = StockLedger.objects.filter(
            tenant=self.request.nexus_tenant,
        ).select_related('product', 'variant').order_by('-created_at')
        date_from = self.request.query_params.get('date_from')
        date_to = self.request.query_params.get('date_to')
        if date_from:
            qs = qs.filter(created_at__gte=date_from)
        if date_to:
            qs = qs.filter(created_at__lte=date_to)
        return qs[:2000]


class StockAdjustmentView(viewsets.GenericViewSet):
    serializer_class = StockAdjustmentSerializer
    permission_classes = [IsWarehouseOperatorOrAbove]

    def create(self, request):
        from .services.stock_service import StockService, StockError
        from apps.nexus_products.models import Product, ProductVariant

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            product = Product.objects.get(
                id=data['product_id'], tenant=request.nexus_tenant
            )
            variant = None
            if data.get('variant_id'):
                variant = ProductVariant.objects.get(
                    id=data['variant_id'], product=product
                )
            entry = StockService.adjust_stock(
                tenant=request.nexus_tenant,
                product=product,
                variant=variant,
                warehouse_id=data.get('warehouse_id', 'DEFAULT'),
                qty_delta=data['qty_delta'],
                reason=data['reason'],
                performed_by=request.user,
            )
            return Response({
                'entry_id': str(entry.id),
                'movement_type': entry.movement_type,
                'qty_delta': entry.qty_delta,
                'balance_after': entry.balance_after,
            }, status=status.HTTP_201_CREATED)

        except StockError as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
        except Product.DoesNotExist:
            return Response({'error': 'Product not found'}, status=status.HTTP_404_NOT_FOUND)


class ReorderRuleViewSet(viewsets.ModelViewSet):
    serializer_class = ReorderRuleSerializer
    filterset_fields = ['product', 'warehouse_id', 'is_active']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsWarehouseOperatorOrAbove()]

    def get_queryset(self):
        return ReorderRule.objects.filter(
            tenant=self.request.nexus_tenant,
        ).select_related('product', 'variant')

    def perform_create(self, serializer):
        serializer.save(
            tenant=self.request.nexus_tenant,
            created_by=self.request.user,
        )

    @action(detail=True, methods=['post'], url_path='trigger')
    def manual_trigger(self, request, pk=None):
        from .tasks import check_reorder_rules
        check_reorder_rules.delay()
        return Response({'message': 'Reorder evaluation queued.'})


class ChannelInventoryRuleViewSet(viewsets.ModelViewSet):
    serializer_class = ChannelInventoryRuleSerializer
    filterset_fields = ['channel', 'product', 'is_active']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsWarehouseOperatorOrAbove()]

    def get_queryset(self):
        return ChannelInventoryRule.objects.filter(
            tenant=self.request.nexus_tenant,
        ).select_related('product', 'variant')

    def perform_create(self, serializer):
        serializer.save(
            tenant=self.request.nexus_tenant,
            created_by=self.request.user,
        )


class _DemandForecastSerializer(drf_serializers.ModelSerializer):
    class Meta:
        model = DemandForecast
        fields = [
            'id', 'variant_id', 'sku', 'period_type', 'period_start',
            'predicted_qty', 'lower_bound', 'upper_bound', 'confidence',
            'model_used', 'reorder_suggested', 'reorder_qty',
            'created_at', 'updated_at',
        ]
        read_only_fields = fields


class DemandForecastViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = _DemandForecastSerializer
    permission_classes = [IsNexusAuthenticated]

    def get_queryset(self):
        qs = DemandForecast.objects.filter(
            tenant=self.request.nexus_tenant,
            is_deleted=False,
        ).order_by('-period_start')

        reorder_param = self.request.query_params.get('reorder_suggested')
        if reorder_param is not None:
            qs = qs.filter(reorder_suggested=reorder_param.lower() == 'true')

        sku_param = self.request.query_params.get('sku')
        if sku_param:
            qs = qs.filter(sku__icontains=sku_param)

        return qs

    @action(detail=False, methods=['get'], url_path='reorder-report')
    def reorder_report(self, request):
        """Return SKUs where reorder is suggested for the current week, ordered by reorder_qty desc."""
        from django.utils import timezone

        today = timezone.now().date()
        week_start = today - timezone.timedelta(days=today.weekday())

        qs = DemandForecast.objects.filter(
            tenant=request.nexus_tenant,
            reorder_suggested=True,
            period_start=week_start,
            period_type='WEEK',
            is_deleted=False,
        ).order_by('-reorder_qty')

        serializer = self.get_serializer(qs, many=True)
        return Response(serializer.data)
