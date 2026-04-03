from rest_framework.routers import DefaultRouter

from .views import ExpiryBatchViewSet, WarrantyClaimViewSet, WarrantyRecordViewSet

router = DefaultRouter()
router.register('records', WarrantyRecordViewSet, basename='warranty-record')
router.register('claims', WarrantyClaimViewSet, basename='warranty-claim')
router.register('expiry-batches', ExpiryBatchViewSet, basename='expiry-batch')

urlpatterns = router.urls
