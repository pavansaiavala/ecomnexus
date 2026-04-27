from django.urls import path
from rest_framework.routers import DefaultRouter

from .hsn_views import (
    HSNAcceptView,
    HSNClassifyNowView,
    HSNReviewQueueView,
)
from .views import (
    CarrierReconciliationViewSet,
    CODReconciliationDashboardView,
    DashboardStatsView,
    EWayBillViewSet,
    GSTR1ExportView,
    GSTR3BSummaryView,
    GSTR9AnnualView,
    HSNSummaryView,
    InvoiceCancelIRNView,
    InvoiceIRNView,
    InvoiceRetryIRNView,
    InvoiceViewSet,
    ITCIngest2AView,
    ITCMatchView,
    PlatformSettlementViewSet,
    ReportRunViewSet,
    ReportTemplateViewSet,
    SettlementFileViewSet,
    TaxRuleViewSet,
    TCSRecordViewSet,
    TenantGSTNConfigView,
)

router = DefaultRouter()
router.register('invoices', InvoiceViewSet, basename='invoice')
router.register('tax-rules', TaxRuleViewSet, basename='tax-rule')
router.register('tcs', TCSRecordViewSet, basename='tcs')
router.register('eway-bills', EWayBillViewSet, basename='eway-bill')
router.register('carrier-reconciliations', CarrierReconciliationViewSet, basename='carrier-recon')
router.register('settlement-files', SettlementFileViewSet, basename='settlement-file')
router.register('platform-settlements', PlatformSettlementViewSet, basename='platform-settlement')
router.register('report-templates', ReportTemplateViewSet, basename='report-template')
router.register('report-runs',      ReportRunViewSet,      basename='report-run')

urlpatterns = router.urls + [
    path('cod-reconciliation/', CODReconciliationDashboardView.as_view(), name='cod-reconciliation'),
    path('dashboard-stats/', DashboardStatsView.as_view(), name='dashboard-stats'),
    # GST Compliance (FIN-008, FIN-020, FIN-021, FIN-022, Phase 2.5)
    path('gstr1/export/', GSTR1ExportView.as_view(), name='gstr1-export'),
    path('gstr3b/summary/', GSTR3BSummaryView.as_view(), name='gstr3b-summary'),
    path('gstr9/annual/', GSTR9AnnualView.as_view(), name='gstr9-annual'),
    path('hsn-summary/', HSNSummaryView.as_view(), name='hsn-summary'),
    path('itc/ingest-2a/', ITCIngest2AView.as_view(), name='itc-ingest-2a'),
    path('itc/match/', ITCMatchView.as_view(), name='itc-match'),
    path('invoices/<uuid:invoice_id>/submit-irn/', InvoiceIRNView.as_view(), name='invoice-submit-irn'),
    path('invoices/<uuid:invoice_id>/retry-irn/', InvoiceRetryIRNView.as_view(), name='invoice-retry-irn'),
    path('invoices/<uuid:invoice_id>/cancel-irn/', InvoiceCancelIRNView.as_view(), name='invoice-cancel-irn'),
    path('gstn-config/', TenantGSTNConfigView.as_view(), name='gstn-config'),
    # Phase 2.4: HSN AI classifier admin endpoints
    path('hsn/review-queue/',                 HSNReviewQueueView.as_view(), name='hsn-review-queue'),
    path('hsn/review/<uuid:product_id>/accept/', HSNAcceptView.as_view(),    name='hsn-review-accept'),
    path('hsn/classify/',                     HSNClassifyNowView.as_view(), name='hsn-classify-now'),
]
