from rest_framework.routers import DefaultRouter

from .views import CustomerAddressViewSet, CustomerSegmentViewSet, CustomerViewSet

router = DefaultRouter()
router.register('customers', CustomerViewSet, basename='customer')
router.register('customer-addresses', CustomerAddressViewSet, basename='customer-address')
router.register('customer-segments', CustomerSegmentViewSet, basename='customer-segment')

urlpatterns = router.urls
