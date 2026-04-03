from rest_framework import viewsets

from apps.nexus_core.permissions import IsOpsManagerOrAbove, IsPluginActive

from .models import BinLocation, CycleCount, PickTask, WarehouseZone
from .serializers import (
    BinLocationSerializer,
    CycleCountSerializer,
    PickTaskSerializer,
    WarehouseZoneSerializer,
)

WMS_PERMS = [IsOpsManagerOrAbove, IsPluginActive.for_plugin('WMS')]


class WarehouseZoneViewSet(viewsets.ModelViewSet):
    serializer_class = WarehouseZoneSerializer
    permission_classes = WMS_PERMS
    filterset_fields = ['warehouse', 'zone_type', 'is_active']

    def get_queryset(self):
        return WarehouseZone.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class BinLocationViewSet(viewsets.ModelViewSet):
    serializer_class = BinLocationSerializer
    permission_classes = WMS_PERMS
    filterset_fields = ['zone']

    def get_queryset(self):
        return BinLocation.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class PickTaskViewSet(viewsets.ModelViewSet):
    serializer_class = PickTaskSerializer
    permission_classes = WMS_PERMS
    filterset_fields = ['status', 'operator']

    def get_queryset(self):
        return PickTask.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class CycleCountViewSet(viewsets.ModelViewSet):
    serializer_class = CycleCountSerializer
    permission_classes = WMS_PERMS
    filterset_fields = ['warehouse', 'status']

    def get_queryset(self):
        return CycleCount.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)
