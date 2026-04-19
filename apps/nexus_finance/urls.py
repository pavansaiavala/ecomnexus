from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    CarrierReconciliationViewSet,
    CODReconciliationDashboardView,
    DashboardStatsView,
    GSTR1ExportView,
    GSTR3BSummaryView,
    HSNSummaryView,
    InvoiceIRNView,
    InvoiceViewSet,
    PlatformSettlementViewSet,
    ReportRunViewSet,
    ReportTemplateViewSet,
    SettlementFileViewSet,
    TaxRuleViewSet,
    TenantGSTNConfigView,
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
    # GST Compliance (FIN-008, FIN-020, FIN-021, FIN-022)
    path('gstr1/export/', GSTR1ExportView.as_view(), name='gstr1-export'),
    path('gstr3b/summary/', GSTR3BSummaryView.as_view(), name='gstr3b-summary'),
    path('hsn-summary/', HSNSummaryView.as_view(), name='hsn-summary'),
    path('invoices/<uuid:invoice_id>/submit-irn/', InvoiceIRNView.as_view(), name='invoice-submit-irn'),
    path('gstn-config/', TenantGSTNConfigView.as_view(), name='gstn-config'),
]
