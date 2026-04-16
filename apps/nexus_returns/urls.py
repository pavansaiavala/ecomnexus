from rest_framework.routers import DefaultRouter

from .views import ReturnShipmentViewSet, ReturnViewSet, ReturnPolicyViewSet, ReturnExchangeViewSet

router = DefaultRouter()
router.register('returns', ReturnViewSet, basename='return')
router.register('return-shipments', ReturnShipmentViewSet, basename='return-shipment')
router.register('return-policies', ReturnPolicyViewSet, basename='return-policy')
router.register('return-exchanges', ReturnExchangeViewSet, basename='return-exchange')

urlpatterns = router.urls
