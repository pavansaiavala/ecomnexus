from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    DarkStoreInventoryViewSet,
    DarkStoreViewSet,
    DeliverySlotAvailabilityView,
    DeliverySlotViewSet,
    HyperlocalZoneViewSet,
)

router = DefaultRouter()
router.register('zones', HyperlocalZoneViewSet, basename='hyperlocal-zone')
router.register('delivery-slots', DeliverySlotViewSet, basename='delivery-slot')
router.register('dark-stores', DarkStoreViewSet, basename='dark-store')
router.register('dark-store-inventory', DarkStoreInventoryViewSet, basename='dark-store-inventory')

urlpatterns = router.urls + [
    path('slot-availability/', DeliverySlotAvailabilityView.as_view(), name='slot-availability'),
]
