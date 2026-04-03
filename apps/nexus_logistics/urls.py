from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.nexus_logistics.views import (
    CarrierRoutingRuleViewSet,
    CarrierViewSet,
    CarrierWebhookView,
    ManifestViewSet,
    NDRViewSet,
    ShipmentViewSet,
)

router = DefaultRouter()
router.register('carriers', CarrierViewSet, basename='carrier')
router.register('shipments', ShipmentViewSet, basename='shipment')
router.register('manifests', ManifestViewSet, basename='manifest')
router.register('ndrs', NDRViewSet, basename='ndr')
router.register('routing-rules', CarrierRoutingRuleViewSet, basename='routing-rule')

urlpatterns = [
    path('', include(router.urls)),
    path('webhooks/<str:carrier_code>/', CarrierWebhookView.as_view(), name='carrier-webhook'),
]
