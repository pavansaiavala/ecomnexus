from rest_framework.routers import DefaultRouter

from .views import (
    ChannelHealthViewSet,
    ChannelSkuMappingViewSet,
    MarketplaceOrderViewSet,
    MarketplacePnLViewSet,
    MarketplaceSyncViewSet,
    PlatformFeeViewSet,
)

router = DefaultRouter()
router.register('orders', MarketplaceOrderViewSet, basename='marketplace-order')
router.register('platform-fees', PlatformFeeViewSet, basename='platform-fee')
router.register('pnl', MarketplacePnLViewSet, basename='marketplace-pnl')
router.register('sku-mappings', ChannelSkuMappingViewSet, basename='channel-sku-mapping')
router.register('health', ChannelHealthViewSet, basename='channel-health')
router.register('sync', MarketplaceSyncViewSet, basename='marketplace-sync')

urlpatterns = router.urls
