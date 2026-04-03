from rest_framework.routers import DefaultRouter

from .views import BinLocationViewSet, CycleCountViewSet, PickTaskViewSet, WarehouseZoneViewSet

router = DefaultRouter()
router.register('zones', WarehouseZoneViewSet, basename='warehouse-zone')
router.register('bins', BinLocationViewSet, basename='bin-location')
router.register('pick-tasks', PickTaskViewSet, basename='pick-task')
router.register('cycle-counts', CycleCountViewSet, basename='cycle-count')

urlpatterns = router.urls
