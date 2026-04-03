from rest_framework import viewsets

from apps.nexus_core.permissions import IsNexusAuthenticated, IsOpsManagerOrAbove, IsSettingsAdmin

from .models import NotificationLog, NotificationPreference, NotificationTemplate
from .serializers import (
    NotificationLogSerializer,
    NotificationPreferenceSerializer,
    NotificationTemplateSerializer,
)


class NotificationTemplateViewSet(viewsets.ModelViewSet):
    serializer_class = NotificationTemplateSerializer
    filterset_fields = ['channel', 'event_type', 'is_active']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsSettingsAdmin()]

    def get_queryset(self):
        return NotificationTemplate.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class NotificationLogViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = NotificationLogSerializer
    permission_classes = [IsOpsManagerOrAbove]
    filterset_fields = ['channel', 'status']
    search_fields = ['recipient_phone', 'recipient_email']

    def get_queryset(self):
        return NotificationLog.objects.filter(tenant=self.request.nexus_tenant)


class NotificationPreferenceViewSet(viewsets.ModelViewSet):
    serializer_class = NotificationPreferenceSerializer
    filterset_fields = ['customer', 'channel', 'event_type']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return NotificationPreference.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)
