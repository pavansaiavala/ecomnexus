from rest_framework import viewsets

from apps.nexus_core.permissions import IsOpsManagerOrAbove, IsPluginActive

from .models import B2BAccount, B2BPriceTier, B2BPurchaseOrder
from .serializers import B2BAccountSerializer, B2BPriceTierSerializer, B2BPurchaseOrderSerializer

B2B_PERMS = [IsOpsManagerOrAbove, IsPluginActive.for_plugin('B2B_PORTAL')]


class B2BAccountViewSet(viewsets.ModelViewSet):
    serializer_class = B2BAccountSerializer
    permission_classes = B2B_PERMS
    search_fields = ['company_name', 'gstin']

    def get_queryset(self):
        return B2BAccount.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class B2BPurchaseOrderViewSet(viewsets.ModelViewSet):
    serializer_class = B2BPurchaseOrderSerializer
    permission_classes = B2B_PERMS
    filterset_fields = ['status', 'b2b_account']
    search_fields = ['po_number']

    def get_queryset(self):
        return B2BPurchaseOrder.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class B2BPriceTierViewSet(viewsets.ModelViewSet):
    serializer_class = B2BPriceTierSerializer
    permission_classes = B2B_PERMS
    filterset_fields = ['product', 'b2b_account']

    def get_queryset(self):
        return B2BPriceTier.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)
