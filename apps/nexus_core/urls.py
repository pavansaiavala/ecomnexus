from rest_framework.routers import DefaultRouter

from .views import (
    ApiKeyViewSet,
    AuditLogViewSet,
    FeatureFlagViewSet,
    PermissionViewSet,
    PluginConfigViewSet,
    RolePermissionViewSet,
    SecurityAlertViewSet,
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
# Phase 1: RBAC & Security
router.register('permissions', PermissionViewSet, basename='permission')
router.register('role-permissions', RolePermissionViewSet, basename='role-permission')
router.register('security-alerts', SecurityAlertViewSet, basename='security-alert')

urlpatterns = router.urls
