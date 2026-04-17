from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from django.utils import timezone

from apps.nexus_core.permissions import IsOpsManagerOrAbove, IsPluginActive

from .models import BridgeAgent, HardwareDevice, PrintJob
from .serializers import BridgeAgentSerializer, HardwareDeviceSerializer, PrintJobSerializer

HW_PERMS = [IsOpsManagerOrAbove, IsPluginActive.for_plugin('HARDWARE')]


class HardwareDeviceViewSet(viewsets.ModelViewSet):
    serializer_class = HardwareDeviceSerializer
    permission_classes = HW_PERMS
    filterset_fields = ['device_type', 'store', 'is_active']

    def get_queryset(self):
        return HardwareDevice.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class PrintJobViewSet(viewsets.ModelViewSet):
    serializer_class = PrintJobSerializer
    permission_classes = HW_PERMS
    filterset_fields = ['device', 'job_type', 'status']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_queryset(self):
        return PrintJob.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class BridgeAgentViewSet(viewsets.ModelViewSet):
    serializer_class = BridgeAgentSerializer
    permission_classes = HW_PERMS
    filterset_fields = ['store', 'is_online']

    def get_queryset(self):
        return BridgeAgent.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=True, methods=['post'], url_path='heartbeat')
    def heartbeat(self, request, pk=None):
        """POST /api/hardware/bridge-agents/:id/heartbeat/ — update last_heartbeat_at."""
        agent = self.get_object()
        agent.is_online          = True
        agent.last_heartbeat_at  = timezone.now()
        agent.version            = request.data.get('version', agent.version)
        agent.save(update_fields=['is_online', 'last_heartbeat_at', 'version', 'updated_at'])
        return Response({'status': 'ok', 'last_heartbeat_at': agent.last_heartbeat_at})
