from rest_framework.routers import DefaultRouter

from .views import (
    NotificationLogViewSet,
    NotificationPreferenceViewSet,
    NotificationTemplateViewSet,
)

router = DefaultRouter()
router.register('notification-templates', NotificationTemplateViewSet, basename='notification-template')
router.register('notification-logs', NotificationLogViewSet, basename='notification-log')
router.register('notification-preferences', NotificationPreferenceViewSet, basename='notification-preference')

urlpatterns = router.urls
