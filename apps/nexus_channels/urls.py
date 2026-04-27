"""
URL routing for nexus_channels.

Includes:
  - DRF router for connection/mapping/job management
  - Webhook receiver endpoint (CSRF-exempt)
  - App Connections API endpoints
"""
from __future__ import annotations

from django.urls import path
from rest_framework.routers import DefaultRouter

from apps.nexus_channels.app_connections_views import (
    AppConnectionsViewSet,
    ChannelCatalogView,
    ChannelCatalogDetailView,
    ConnectionValidateView,
    TenantConnectionsSummaryView,
)
from apps.nexus_channels.views import (
    ChannelConnectionViewSet,
    ChannelHealthView,
    ChannelPricingRuleViewSet,
    ChannelPushLogViewSet,
    ChannelSKUMappingViewSet,
    ChannelWebhookLogViewSet,
    SyncJobViewSet,
)
from apps.nexus_channels.webhooks.router import WebhookReceiverView

app_name = 'nexus_channels'

# Legacy router (kept for backward compatibility)
legacy_router = DefaultRouter()
legacy_router.register(r'connections', ChannelConnectionViewSet, basename='connection-legacy')
legacy_router.register(r'sku-mappings', ChannelSKUMappingViewSet, basename='sku-mapping')
legacy_router.register(r'sync-jobs', SyncJobViewSet, basename='sync-job')
legacy_router.register(r'webhook-logs', ChannelWebhookLogViewSet, basename='webhook-log')
legacy_router.register(r'push-logs', ChannelPushLogViewSet, basename='push-log')
legacy_router.register(r'pricing-rules', ChannelPricingRuleViewSet, basename='pricing-rule')

# App Connections router (new API)
app_connections_router = DefaultRouter()
app_connections_router.register(
    r'app-connections',
    AppConnectionsViewSet,
    basename='app-connection'
)

urlpatterns = [
    # Webhook receiver (CSRF exempt)
    path(
        'webhooks/<str:channel_code>/<str:connection_id>/',
        WebhookReceiverView.as_view(),
        name='webhook-receiver',
    ),
    # Health dashboard
    path('health/', ChannelHealthView.as_view(), name='channel-health'),

    # App Connections API endpoints
    # Channel catalog
    path('catalog/', ChannelCatalogView.as_view(), name='channel-catalog'),
    path('catalog/<str:channel_code>/', ChannelCatalogDetailView.as_view(), name='channel-catalog-detail'),

    # Connection validation
    path('connections/validate/', ConnectionValidateView.as_view(), name='connection-validate'),

    # Tenant connections summary
    path('connections-summary/', TenantConnectionsSummaryView.as_view(), name='connections-summary'),
]

# Include both routers
urlpatterns += legacy_router.urls
urlpatterns += app_connections_router.urls
