from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.permissions import IsNexusAuthenticated, IsOpsManagerOrAbove, IsSuperAdmin

from .models import ZeronPrompt, ZeronTask
from .serializers import (
    ZeronPromptSerializer,
    ZeronTaskCreateSerializer,
    ZeronTaskSerializer,
    ZeronUsageSerializer,
)
from .services.rate_limiter import get_usage
from .tasks import run_zeron_task


class ZeronTaskViewSet(viewsets.ModelViewSet):
    serializer_class = ZeronTaskSerializer
    filterset_fields = ['task_type', 'provider', 'status']
    ordering_fields = ['created_at', 'latency_ms']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return ZeronTask.objects.filter(tenant=self.request.nexus_tenant)

    def create(self, request, *args, **kwargs):
        """Submit a new AI task for async processing."""
        serializer = ZeronTaskCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        task = ZeronTask.objects.create(
            tenant=request.nexus_tenant,
            created_by=request.user,
            task_type=serializer.validated_data['task_type'],
            input_json=serializer.validated_data['input_json'],
            provider='OLLAMA',  # Default, router will reassign
            model='pending',
            status='PENDING',
        )

        # Dispatch to Celery
        run_zeron_task.delay(str(task.id))

        return Response(
            ZeronTaskSerializer(task).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=False, methods=['get'], url_path='usage')
    def usage(self, request):
        """Get current AI usage stats for the tenant."""
        usage_data = get_usage(request.nexus_tenant)
        serializer = ZeronUsageSerializer(usage_data)
        return Response(serializer.data)


class ZeronPromptViewSet(viewsets.ModelViewSet):
    serializer_class = ZeronPromptSerializer
    permission_classes = [IsSuperAdmin]
    filterset_fields = ['task_type', 'is_active']

    def get_queryset(self):
        return ZeronPrompt.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)
