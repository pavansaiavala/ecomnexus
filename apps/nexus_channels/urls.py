"""
URL routing for nexus_channels.

Includes:
  - DRF router for connection/mapping/job management
  - Webhook receiver endpoint (CSRF-exempt)
"""
from __future__ import annotations

from django.urls import path
from rest_framework.routers import DefaultRouter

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

router = DefaultRouter()
router.register(r'connections', ChannelConnectionViewSet, basename='connection')
router.register(r'sku-mappings', ChannelSKUMappingViewSet, basename='sku-mapping')
router.register(r'sync-jobs', SyncJobViewSet, basename='sync-job')
router.register(r'webhook-logs', ChannelWebhookLogViewSet, basename='webhook-log')
router.register(r'push-logs', ChannelPushLogViewSet, basename='push-log')
router.register(r'pricing-rules', ChannelPricingRuleViewSet, basename='pricing-rule')

urlpatterns = [
    # Webhook receiver (CSRF exempt)
    path(
        'webhooks/<str:channel_code>/<str:connection_id>/',
        WebhookReceiverView.as_view(),
        name='webhook-receiver',
    ),
    # Health dashboard
    path('health/', ChannelHealthView.as_view(), name='channel-health'),
]

urlpatterns += router.urls
