from rest_framework.routers import DefaultRouter

from .views import B2BAccountViewSet, B2BPriceTierViewSet, B2BPurchaseOrderViewSet

router = DefaultRouter()
router.register('accounts', B2BAccountViewSet, basename='b2b-account')
router.register('purchase-orders', B2BPurchaseOrderViewSet, basename='b2b-purchase-order')
router.register('price-tiers', B2BPriceTierViewSet, basename='b2b-price-tier')

urlpatterns = router.urls
