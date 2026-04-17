from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    NotificationAnalyticsView,
    NotificationLogViewSet,
    NotificationPreferenceViewSet,
    NotificationTemplateViewSet,
)

router = DefaultRouter()
router.register('templates', NotificationTemplateViewSet, basename='notification-template')
router.register('preferences', NotificationPreferenceViewSet, basename='notification-preference')
router.register('logs', NotificationLogViewSet, basename='notification-log')

urlpatterns = router.urls + [
    path('analytics/', NotificationAnalyticsView.as_view(), name='notification-analytics'),
]
