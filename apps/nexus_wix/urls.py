from django.urls import path

from .views import (
    WixConnectionView,
    WixHealthView,
    WixInventorySyncView,
    WixOAuthCallbackView,
    WixSyncView,
    WixWebhookView,
)

urlpatterns = [
    # OAuth
    path('oauth/callback/', WixOAuthCallbackView.as_view(), name='wix-oauth-callback'),

    # Webhooks
    path('webhooks/', WixWebhookView.as_view(), name='wix-webhooks'),

    # Connection management
    path('connection/', WixConnectionView.as_view(), name='wix-connection'),

    # Health check
    path('health/', WixHealthView.as_view(), name='wix-health'),

    # Sync operations
    path('sync/orders/', WixSyncView.as_view(), name='wix-sync-orders'),
    path('sync/order/', WixSyncView.as_view(), name='wix-sync-order'),
    path('sync/inventory/', WixInventorySyncView.as_view(), name='wix-sync-inventory'),
]
