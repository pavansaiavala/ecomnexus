from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.permissions import IsNexusAuthenticated, IsOpsManagerOrAbove

from .models import (
    ChannelInventoryRule,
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
        return [IsOpsManagerOrAbove()]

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
        return [IsOpsManagerOrAbove()]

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
        return [IsOpsManagerOrAbove()]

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
        return [IsOpsManagerOrAbove()]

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
        return [IsOpsManagerOrAbove()]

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

    def get_permissions(self):
        return [IsNexusAuthenticated()]

    def get_queryset(self):
        return StockBalance.objects.filter(
            tenant=self.request.nexus_tenant,
        ).select_related('product', 'variant')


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
    permission_classes = [IsOpsManagerOrAbove]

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
        return [IsOpsManagerOrAbove()]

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
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return ChannelInventoryRule.objects.filter(
            tenant=self.request.nexus_tenant,
        ).select_related('product', 'variant')

    def perform_create(self, serializer):
        serializer.save(
            tenant=self.request.nexus_tenant,
            created_by=self.request.user,
        )
