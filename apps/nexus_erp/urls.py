from rest_framework.routers import DefaultRouter

from .views import ERPMappingViewSet, ERPSyncLogViewSet

router = DefaultRouter()
router.register('sync-logs', ERPSyncLogViewSet, basename='erp-sync-log')
router.register('mappings', ERPMappingViewSet, basename='erp-mapping')

urlpatterns = router.urls
