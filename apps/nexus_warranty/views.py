from rest_framework import viewsets

from apps.nexus_core.permissions import IsOpsManagerOrAbove, IsPluginActive

from .models import ExpiryBatch, WarrantyClaim, WarrantyRecord
from .serializers import ExpiryBatchSerializer, WarrantyClaimSerializer, WarrantyRecordSerializer

WARRANTY_PERMS = [IsOpsManagerOrAbove, IsPluginActive.for_plugin('WARRANTY')]


class WarrantyRecordViewSet(viewsets.ModelViewSet):
    serializer_class = WarrantyRecordSerializer
    permission_classes = WARRANTY_PERMS
    filterset_fields = ['customer', 'product', 'is_active']
    search_fields = ['serial_number']

    def get_queryset(self):
        return WarrantyRecord.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class WarrantyClaimViewSet(viewsets.ModelViewSet):
    serializer_class = WarrantyClaimSerializer
    permission_classes = WARRANTY_PERMS
    filterset_fields = ['status', 'warranty']

    def get_queryset(self):
        return WarrantyClaim.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class ExpiryBatchViewSet(viewsets.ModelViewSet):
    serializer_class = ExpiryBatchSerializer
    permission_classes = WARRANTY_PERMS
    filterset_fields = ['product']
    ordering_fields = ['expiry_date', 'quantity_remaining']

    def get_queryset(self):
        return ExpiryBatch.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)
