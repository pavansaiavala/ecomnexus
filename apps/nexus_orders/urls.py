from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.nexus_orders.views import (
    CheckoutAssessView,
    MarketplaceWebhookView,
    OrderViewSet,
    WooCommerceWebhookView,
    ShopifyWebhookView,
    CancellationPolicyViewSet,
    RTORecordViewSet,
)

router = DefaultRouter()
router.register('', OrderViewSet, basename='order')
router.register('cancellation-policies', CancellationPolicyViewSet, basename='cancellation-policy')
router.register('rto', RTORecordViewSet, basename='rto')

urlpatterns = [
    path('', include(router.urls)),
    path('checkout/assess/', CheckoutAssessView.as_view(), name='checkout-assess'),
    path('webhooks/woocommerce/', WooCommerceWebhookView.as_view(), name='wc-webhook'),
    path('webhooks/shopify/', ShopifyWebhookView.as_view(), name='shopify-webhook'),
    path('webhooks/marketplace/<str:platform>/', MarketplaceWebhookView.as_view(), name='marketplace-webhook'),
]
