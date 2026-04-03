from rest_framework.routers import DefaultRouter

from .views import (
    ApiKeyViewSet,
    AuditLogViewSet,
    FeatureFlagViewSet,
    PluginConfigViewSet,
    TenantSettingsViewSet,
    UserViewSet,
)

router = DefaultRouter()
router.register('users', UserViewSet, basename='user')
router.register('settings', TenantSettingsViewSet, basename='settings')
router.register('api-keys', ApiKeyViewSet, basename='api-key')
router.register('plugins', PluginConfigViewSet, basename='plugin')
router.register('feature-flags', FeatureFlagViewSet, basename='feature-flag')
router.register('audit-logs', AuditLogViewSet, basename='audit-log')

urlpatterns = router.urls
