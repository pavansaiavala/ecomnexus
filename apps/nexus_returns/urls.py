from rest_framework.routers import DefaultRouter

from .views import ReturnShipmentViewSet, ReturnViewSet

router = DefaultRouter()
router.register('returns', ReturnViewSet, basename='return')
router.register('return-shipments', ReturnShipmentViewSet, basename='return-shipment')

urlpatterns = router.urls
