from rest_framework.routers import DefaultRouter

from .views import (
    InventoryTransactionViewSet,
    PlatformInventoryViewSet,
    PlatformThresholdViewSet,
    StockBucketViewSet,
    TransferOrderViewSet,
)

router = DefaultRouter()
router.register('stock-buckets', StockBucketViewSet, basename='stock-bucket')
router.register('platform-inventory', PlatformInventoryViewSet, basename='platform-inventory')
router.register('inventory-transactions', InventoryTransactionViewSet, basename='inventory-transaction')
router.register('transfer-orders', TransferOrderViewSet, basename='transfer-order')
router.register('platform-thresholds', PlatformThresholdViewSet, basename='platform-threshold')

urlpatterns = router.urls
