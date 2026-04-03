from rest_framework.routers import DefaultRouter

from .views import MarketplaceOrderViewSet, MarketplacePnLViewSet, PlatformFeeViewSet

router = DefaultRouter()
router.register('orders', MarketplaceOrderViewSet, basename='marketplace-order')
router.register('platform-fees', PlatformFeeViewSet, basename='platform-fee')
router.register('pnl', MarketplacePnLViewSet, basename='marketplace-pnl')

urlpatterns = router.urls
