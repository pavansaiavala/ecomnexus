from rest_framework.routers import DefaultRouter

from .views import DesignApprovalViewSet, PrintVendorViewSet, ProductionJobViewSet

router = DefaultRouter()
router.register('vendors', PrintVendorViewSet, basename='print-vendor')
router.register('production-jobs', ProductionJobViewSet, basename='production-job')
router.register('design-approvals', DesignApprovalViewSet, basename='design-approval')

urlpatterns = router.urls
