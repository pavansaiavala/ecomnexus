from django.urls import path

from .views import (
    DukaanConnectionView,
    DukaanHealthView,
    DukaanInventorySyncView,
    DukaanSyncView,
    DukaanWebhookView,
)

urlpatterns = [
    # Webhooks
    path('webhooks/', DukaanWebhookView.as_view(), name='dukaan-webhooks'),

    # Connection management
    path('connection/', DukaanConnectionView.as_view(), name='dukaan-connection'),

    # Health check
    path('health/', DukaanHealthView.as_view(), name='dukaan-health'),

    # Sync operations
    path('sync/orders/', DukaanSyncView.as_view(), name='dukaan-sync-orders'),
    path('sync/order/', DukaanSyncView.as_view(), name='dukaan-sync-order'),
    path('sync/inventory/', DukaanInventorySyncView.as_view(), name='dukaan-sync-inventory'),
]
