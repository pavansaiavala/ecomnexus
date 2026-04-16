from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.permissions import IsOpsManagerOrAbove, IsPluginActive

from .models import (
    BinLocation, CycleCount, PickTask, WarehouseZone,
    Warehouse, PackingStation, PutawayTask, OperatorShift,
)
from .serializers import (
    BinLocationSerializer,
    CycleCountSerializer,
    PickTaskSerializer,
    WarehouseZoneSerializer,
    WarehouseSerializer,
    PackingStationSerializer,
    PutawayTaskSerializer,
    OperatorShiftSerializer,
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
    filterset_fields = ['status', 'operator', 'wave_id', 'task_type', 'pick_priority']

    def get_queryset(self):
        return PickTask.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=True, methods=['post'])
    def scan(self, request, pk=None):
        """Scan barcode to mark item as picked."""
        from .services.pick_scan_service import PickScanService
        pick_task = self.get_object()
        data = request.data

        result = PickScanService.scan_item(
            pick_task,
            sku=data.get('sku'),
            barcode=data.get('barcode'),
            qty_picked=int(data.get('qty_picked', 1)),
            scanned_by=request.user,
        )
        return Response(result, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'])
    def weight(self, request, pk=None):
        """Verify package weight on scale."""
        from .services.pick_scan_service import PickScanService
        pick_task = self.get_object()
        data = request.data

        result = PickScanService.verify_weight(
            pick_task,
            weight_actual_g=int(data.get('weight_actual_g')),
            weight_expected_g=int(data.get('weight_expected_g')),
        )
        return Response(result, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'])
    def label_print(self, request, pk=None):
        """Mark shipping label as printed."""
        from .services.pick_scan_service import PickScanService
        pick_task = self.get_object()
        PickScanService.mark_label_printed(pick_task)
        return Response(
            {'success': True, 'message': 'Label marked as printed.'},
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=['patch'])
    def assign_packing(self, request, pk=None):
        """Assign pick task to packing station."""
        pick_task = self.get_object()
        packing_station_id = request.data.get('packing_station_id')

        try:
            packing_station = PackingStation.objects.get(
                tenant=self.request.nexus_tenant,
                id=packing_station_id,
            )
            pick_task.packing_station = packing_station
            pick_task.save(update_fields=['packing_station', 'updated_at'])
            return Response(
                {'success': True, 'message': f'Assigned to {packing_station.code}.'},
                status=status.HTTP_200_OK,
            )
        except PackingStation.DoesNotExist:
            return Response(
                {'success': False, 'error': 'Packing station not found.'},
                status=status.HTTP_400_BAD_REQUEST,
            )


class CycleCountViewSet(viewsets.ModelViewSet):
    serializer_class = CycleCountSerializer
    permission_classes = WMS_PERMS
    filterset_fields = ['warehouse', 'status']

    def get_queryset(self):
        return CycleCount.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


# ── Phase 6 ViewSets ──────────────────────────────────────────────────────


class WarehouseViewSet(viewsets.ModelViewSet):
    serializer_class = WarehouseSerializer
    permission_classes = WMS_PERMS
    filterset_fields = ['code', 'is_active']

    def get_queryset(self):
        return Warehouse.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class PackingStationViewSet(viewsets.ModelViewSet):
    serializer_class = PackingStationSerializer
    permission_classes = WMS_PERMS
    filterset_fields = ['warehouse', 'is_active']

    def get_queryset(self):
        return PackingStation.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class PutawayTaskViewSet(viewsets.ModelViewSet):
    serializer_class = PutawayTaskSerializer
    permission_classes = WMS_PERMS
    filterset_fields = ['warehouse', 'status', 'operator', 'sku']

    def get_queryset(self):
        return PutawayTask.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class OperatorShiftViewSet(viewsets.ModelViewSet):
    serializer_class = OperatorShiftSerializer
    permission_classes = WMS_PERMS
    filterset_fields = ['warehouse', 'operator', 'shift_type', 'shift_date']

    def get_queryset(self):
        return OperatorShift.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)
