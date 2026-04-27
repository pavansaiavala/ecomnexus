from rest_framework.routers import DefaultRouter

from .views import (
    ChannelInventoryRuleViewSet,
    DemandForecastViewSet,
    InventoryTransactionViewSet,
    PlatformInventoryViewSet,
    PlatformThresholdViewSet,
    ReorderRuleViewSet,
    StockAdjustmentView,
    StockBalanceViewSet,
    StockBucketViewSet,
    StockLedgerViewSet,
    TransferOrderViewSet,
)

router = DefaultRouter()
router.register('stock-buckets', StockBucketViewSet, basename='stock-bucket')
router.register('platform-inventory', PlatformInventoryViewSet, basename='platform-inventory')
router.register('inventory-transactions', InventoryTransactionViewSet, basename='inventory-transaction')
router.register('transfer-orders', TransferOrderViewSet, basename='transfer-order')
router.register('platform-thresholds', PlatformThresholdViewSet, basename='platform-threshold')

# Phase 4: New schema
router.register('stock-balances', StockBalanceViewSet, basename='stock-balance')
router.register('stock-ledger', StockLedgerViewSet, basename='stock-ledger')
router.register('adjustments', StockAdjustmentView, basename='stock-adjustment')
router.register('reorder-rules', ReorderRuleViewSet, basename='reorder-rule')
router.register('channel-rules', ChannelInventoryRuleViewSet, basename='channel-rule')

# Phase 6.6: Demand Forecasting
router.register('inventory/forecasts', DemandForecastViewSet, basename='demand-forecast')

urlpatterns = router.urls
