from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    ApiKeyViewSet,
    AuditLogViewSet,
    CustomTriggerDefinitionViewSet,
    DashboardLayoutViewSet,
    FeatureFlagViewSet,
    FlowAssignmentViewSet,
    FlowDefinitionViewSet,
    FlowStatusViewSet,
    FlowTransitionViewSet,
    PermissionViewSet,
    PluginConfigViewSet,
    RolePermissionViewSet,
    SecurityAlertViewSet,
    TenantSettingsViewSet,
    UserViewSet,
    WebhookEndpointViewSet,
    WorkflowExecutionViewSet,
    WorkflowRuleLintView,
    WorkflowRuleStatsView,
    WorkflowRuleVersionViewSet,
    WorkflowRuleViewSet,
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
# Phase 2: Workflow Automation
router.register('workflow-rules', WorkflowRuleViewSet, basename='workflow-rule')
router.register('workflow-rule-versions', WorkflowRuleVersionViewSet, basename='workflow-rule-version')
router.register('workflow-executions', WorkflowExecutionViewSet, basename='workflow-execution')
router.register('webhook-endpoints', WebhookEndpointViewSet, basename='webhook-endpoint')
# Flow Builder
router.register('flow-definitions', FlowDefinitionViewSet, basename='flow-definition')
router.register('flow-statuses', FlowStatusViewSet, basename='flow-status')
router.register('flow-transitions', FlowTransitionViewSet, basename='flow-transition')
router.register('flow-assignments', FlowAssignmentViewSet, basename='flow-assignment')
# Custom Triggers
router.register('custom-triggers', CustomTriggerDefinitionViewSet, basename='custom-trigger')
# Dashboard Layouts
router.register('dashboard-layouts', DashboardLayoutViewSet, basename='dashboard-layout')

urlpatterns = router.urls + [
    # Phase 1.3 — Workflow hardening endpoints.
    # Registered at /api/workflow/rules/<id>/{lint,stats}/ to keep them
    # namespaced separately from the main /api/workflow-rules/ viewset.
    path(
        'workflow/rules/<uuid:rule_id>/lint/',
        WorkflowRuleLintView.as_view(),
        name='workflow-rule-lint',
    ),
    path(
        'workflow/rules/<uuid:rule_id>/stats/',
        WorkflowRuleStatsView.as_view(),
        name='workflow-rule-stats',
    ),
]
