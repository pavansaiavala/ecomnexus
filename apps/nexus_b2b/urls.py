from rest_framework.routers import DefaultRouter

from .views import (
    B2BAccountViewSet,
    B2BApprovalViewSet,
    B2BInvoiceViewSet,
    B2BPriceTierViewSet,
    B2BPurchaseOrderViewSet,
    B2BQuoteViewSet,
)

router = DefaultRouter()
router.register('accounts', B2BAccountViewSet, basename='b2b-account')
router.register('purchase-orders', B2BPurchaseOrderViewSet, basename='b2b-purchase-order')
router.register('price-tiers', B2BPriceTierViewSet, basename='b2b-price-tier')
router.register('quotes', B2BQuoteViewSet, basename='b2b-quote')
router.register('approvals', B2BApprovalViewSet, basename='b2b-approval')
router.register('invoices', B2BInvoiceViewSet, basename='b2b-invoice')

urlpatterns = router.urls
