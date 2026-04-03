from rest_framework import viewsets

from apps.nexus_core.permissions import IsOpsManagerOrAbove, IsPluginActive

from .models import DesignApproval, PrintVendor, ProductionJob
from .serializers import DesignApprovalSerializer, PrintVendorSerializer, ProductionJobSerializer

CUSTOM_PERMS = [IsOpsManagerOrAbove, IsPluginActive.for_plugin('CUSTOM_PRODUCTS')]


class PrintVendorViewSet(viewsets.ModelViewSet):
    serializer_class = PrintVendorSerializer
    permission_classes = CUSTOM_PERMS

    def get_queryset(self):
        return PrintVendor.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class ProductionJobViewSet(viewsets.ModelViewSet):
    serializer_class = ProductionJobSerializer
    permission_classes = CUSTOM_PERMS
    filterset_fields = ['status', 'vendor']

    def get_queryset(self):
        return ProductionJob.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class DesignApprovalViewSet(viewsets.ModelViewSet):
    serializer_class = DesignApprovalSerializer
    permission_classes = CUSTOM_PERMS
    filterset_fields = ['production_job']

    def get_queryset(self):
        return DesignApproval.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)
