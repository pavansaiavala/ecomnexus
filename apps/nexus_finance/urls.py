from rest_framework.routers import DefaultRouter

from .views import (
    CarrierReconciliationViewSet,
    InvoiceViewSet,
    PlatformSettlementViewSet,
    SettlementFileViewSet,
    TaxRuleViewSet,
)

router = DefaultRouter()
router.register('invoices', InvoiceViewSet, basename='invoice')
router.register('tax-rules', TaxRuleViewSet, basename='tax-rule')
router.register('carrier-reconciliations', CarrierReconciliationViewSet, basename='carrier-recon')
router.register('settlement-files', SettlementFileViewSet, basename='settlement-file')
router.register('platform-settlements', PlatformSettlementViewSet, basename='platform-settlement')

urlpatterns = router.urls
