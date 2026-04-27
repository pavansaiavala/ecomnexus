from django.urls import path

from .views import (
    HostingerConnectionView,
    HostingerHealthView,
    HostingerInventorySyncView,
    HostingerOrdersView,
    HostingerSyncView,
    HostingerWebhookView,
)

urlpatterns = [
    # Webhooks
    path('webhooks/', HostingerWebhookView.as_view(), name='hostinger-webhooks'),

    # Connection management
    path('connect/', HostingerConnectionView.as_view(), name='hostinger-connect'),
    path('connection/', HostingerConnectionView.as_view(), name='hostinger-connection'),

    # Health check
    path('health/', HostingerHealthView.as_view(), name='hostinger-health'),

    # Sync operations
    path('sync/orders/', HostingerSyncView.as_view(), name='hostinger-sync-orders'),
    path('sync/order/', HostingerSyncView.as_view(), name='hostinger-sync-order'),
    path('sync/inventory/', HostingerInventorySyncView.as_view(), name='hostinger-sync-inventory'),

    # Orders
    path('orders/', HostingerOrdersView.as_view(), name='hostinger-orders'),
]
