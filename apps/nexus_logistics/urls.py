from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.nexus_logistics.views import (
    CarrierRoutingRuleViewSet,
    CarrierViewSet,
    CarrierWebhookView,
    ControlTowerView,
    ManifestViewSet,
    NDRViewSet,
    RateCardViewSet,
    ShipmentViewSet,
)

router = DefaultRouter()
router.register('carriers', CarrierViewSet, basename='carrier')
router.register('shipments', ShipmentViewSet, basename='shipment')
router.register('manifests', ManifestViewSet, basename='manifest')
router.register('ndrs', NDRViewSet, basename='ndr')
router.register('routing-rules', CarrierRoutingRuleViewSet, basename='routing-rule')
router.register('rate-cards', RateCardViewSet, basename='rate-card')

urlpatterns = [
    path('', include(router.urls)),
    path('webhooks/<str:carrier_code>/', CarrierWebhookView.as_view(), name='carrier-webhook'),
    path('control-tower/', ControlTowerView.as_view(), name='control-tower'),
]
