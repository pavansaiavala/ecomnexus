from django.urls import path
from rest_framework.routers import DefaultRouter
from rest_framework.views import APIView
from rest_framework.response import Response

from apps.nexus_core.permissions import IsNexusAuthenticated

from .views import (
    NotificationAnalyticsView,
    NotificationLogViewSet,
    NotificationPreferenceViewSet,
    NotificationTemplateViewSet,
)
from .serializers import NotificationLogSerializer

# Primary router — legacy paths (kept for backward compatibility)
router = DefaultRouter()
router.register('templates', NotificationTemplateViewSet, basename='notification-template')
router.register('preferences', NotificationPreferenceViewSet, basename='notification-preference')
router.register('logs', NotificationLogViewSet, basename='notification-log')

# Frontend-facing router — paths the React app expects
fe_router = DefaultRouter()
fe_router.register('notification-templates', NotificationTemplateViewSet, basename='notification-template-fe')
fe_router.register('notification-logs', NotificationLogViewSet, basename='notification-log-fe')


class NotificationInboxView(APIView):
    """GET /api/notifications/inbox/ — Recent notification logs as inbox items."""
    permission_classes = [IsNexusAuthenticated]

    def get(self, request):
        from .models import NotificationLog
        logs = NotificationLog.objects.filter(
            tenant=request.nexus_tenant,
        ).order_by('-created_at')[:50]
        serializer = NotificationLogSerializer(logs, many=True)
        return Response({'results': serializer.data})


class NotificationBellView(APIView):
    """GET /api/notifications/ — Unread / recent notifications for the bell icon."""
    permission_classes = [IsNexusAuthenticated]

    def get(self, request):
        from .models import NotificationLog
        is_read = request.query_params.get('is_read')
        page_size = int(request.query_params.get('page_size', 10))

        qs = NotificationLog.objects.filter(
            tenant=request.nexus_tenant,
        ).order_by('-created_at')

        if is_read is not None:
            qs = qs.filter(status='SENT' if is_read.lower() == 'true' else 'PENDING')

        serializer = NotificationLogSerializer(qs[:page_size], many=True)
        return Response({'results': serializer.data, 'count': qs.count()})


urlpatterns = router.urls + fe_router.urls + [
    path('analytics/', NotificationAnalyticsView.as_view(), name='notification-analytics'),
    # Frontend-facing notification paths
    path('notifications/', NotificationBellView.as_view(), name='notification-bell'),
    path('notifications/inbox/', NotificationInboxView.as_view(), name='notification-inbox'),
    path('notifications/delivery-logs/', NotificationLogViewSet.as_view({'get': 'list'}), name='notification-delivery-logs'),
]
