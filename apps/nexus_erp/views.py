from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.permissions import IsITAdminOrAbove, IsNexusAuthenticated

from .models import ERPMapping, ERPSyncLog
from .serializers import ERPMappingSerializer, ERPSyncLogSerializer
from .tasks import sync_invoice_to_erp


class ERPSyncLogViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ERPSyncLogSerializer
    permission_classes = [IsITAdminOrAbove]
    filterset_fields = ['direction', 'entity_type', 'status']
    ordering_fields = ['created_at', 'synced_at']

    def get_queryset(self):
        return ERPSyncLog.objects.filter(tenant=self.request.nexus_tenant)

    @action(detail=True, methods=['post'], url_path='retry')
    def retry(self, request, pk=None):
        """Retry a failed sync."""
        log = self.get_object()
        if log.status != 'FAILED':
            return Response({'error': 'Only failed syncs can be retried'}, status=400)

        log.status = 'RETRY'
        log.save(update_fields=['status', 'updated_at'])

        if log.entity_type == 'SALES_INVOICE':
            sync_invoice_to_erp.delay(str(log.tenant_id), log.nexus_id)

        return Response({'status': 'retry_queued'})


class ERPMappingViewSet(viewsets.ModelViewSet):
    serializer_class = ERPMappingSerializer
    filterset_fields = ['nexus_model', 'erp_doctype']
    search_fields = ['nexus_id', 'erp_name']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsITAdminOrAbove()]

    def get_queryset(self):
        return ERPMapping.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)
