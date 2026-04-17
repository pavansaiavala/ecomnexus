from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    CarrierReconciliationViewSet,
    CODReconciliationDashboardView,
    DashboardStatsView,
    InvoiceViewSet,
    PlatformSettlementViewSet,
    ReportRunViewSet,
    ReportTemplateViewSet,
    SettlementFileViewSet,
    TaxRuleViewSet,
)

router = DefaultRouter()
router.register('invoices', InvoiceViewSet, basename='invoice')
router.register('tax-rules', TaxRuleViewSet, basename='tax-rule')
router.register('carrier-reconciliations', CarrierReconciliationViewSet, basename='carrier-recon')
router.register('settlement-files', SettlementFileViewSet, basename='settlement-file')
router.register('platform-settlements', PlatformSettlementViewSet, basename='platform-settlement')
router.register('report-templates', ReportTemplateViewSet, basename='report-template')
router.register('report-runs',      ReportRunViewSet,      basename='report-run')

urlpatterns = router.urls + [
    path('cod-reconciliation/', CODReconciliationDashboardView.as_view(), name='cod-reconciliation'),
    path('dashboard-stats/', DashboardStatsView.as_view(), name='dashboard-stats'),
]
