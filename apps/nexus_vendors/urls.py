from rest_framework.routers import DefaultRouter
from .views import (
    GRNViewSet, PurchaseOrderViewSet, VendorDocumentViewSet,
    VendorProductViewSet, VendorViewSet, VendorInvoiceViewSet,
)

router = DefaultRouter()
router.register('vendors',          VendorViewSet,         basename='vendor')
router.register('vendor-documents', VendorDocumentViewSet, basename='vendor-document')
router.register('vendor-products',  VendorProductViewSet,  basename='vendor-product')
router.register('purchase-orders',  PurchaseOrderViewSet,  basename='purchase-order')
router.register('grns',             GRNViewSet,            basename='grn')
router.register('invoices',         VendorInvoiceViewSet,  basename='vendor-invoice')

urlpatterns = router.urls
