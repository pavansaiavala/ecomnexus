from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.permissions import IsNexusAuthenticated, IsOpsManagerOrAbove

from .models import (
    InventoryTransaction,
    PlatformInventory,
    PlatformThreshold,
    StockBucket,
    TransferOrder,
)
from .serializers import (
    InventoryTransactionSerializer,
    PlatformInventorySerializer,
    PlatformThresholdSerializer,
    StockBucketSerializer,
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
