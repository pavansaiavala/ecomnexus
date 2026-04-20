from django.urls import path

from .views import (
    BridgeFraudScoreView,
    BridgeHeartbeatView,
    BridgeMeView,
    BridgeOrderIngestView,
    BridgeOrderRefundView,
    BridgeOrderUpdateStatusView,
    BridgeRegisterView,
    BridgeReturnIntentView,
    BridgeReturnReasonsView,
    BridgeShippingCalculateView,
    BridgeTicketCreateView,
    BridgeTicketReplyView,
    BridgeTicketWidgetBootstrapView,
    BridgeTrackingCollectView,
    BridgeTrackingIdentifyView,
    BridgeUninstallView,
)

app_name = 'nexus_bridges'

urlpatterns = [
    # Installation lifecycle
    path('register/', BridgeRegisterView.as_view(), name='register'),
    path('heartbeat/', BridgeHeartbeatView.as_view(), name='heartbeat'),
    path('uninstall/', BridgeUninstallView.as_view(), name='uninstall'),
    path('me/', BridgeMeView.as_view(), name='me'),

    # Orders
    path('orders/ingest/', BridgeOrderIngestView.as_view(), name='order-ingest'),
    path('orders/update-status/', BridgeOrderUpdateStatusView.as_view(),
         name='order-update-status'),
    path('orders/<uuid:nexus_order_id>/refund/', BridgeOrderRefundView.as_view(),
         name='order-refund'),

    # Returns
    path('returns/intent/', BridgeReturnIntentView.as_view(), name='return-intent'),
    path('returns/reasons/', BridgeReturnReasonsView.as_view(), name='return-reasons'),

    # Tracking + fraud
    path('tracking/collect/', BridgeTrackingCollectView.as_view(),
         name='tracking-collect'),
    path('tracking/identify/', BridgeTrackingIdentifyView.as_view(),
         name='tracking-identify'),
    path('fraud/score/', BridgeFraudScoreView.as_view(), name='fraud-score'),

    # Shipping
    path('shipping/calculate/', BridgeShippingCalculateView.as_view(),
         name='shipping-calculate'),

    # Tickets (widget)
    path('tickets/widget/bootstrap/', BridgeTicketWidgetBootstrapView.as_view(),
         name='tickets-widget-bootstrap'),
    path('tickets/', BridgeTicketCreateView.as_view(), name='ticket-create'),
    path('tickets/<uuid:ticket_id>/reply/', BridgeTicketReplyView.as_view(),
         name='ticket-reply'),
]
