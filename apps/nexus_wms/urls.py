from rest_framework.routers import DefaultRouter

from .views import (
    BinLocationViewSet, CycleCountViewSet, PickTaskViewSet, WarehouseZoneViewSet,
    WarehouseViewSet, PackingStationViewSet, PutawayTaskViewSet, OperatorShiftViewSet,
)

router = DefaultRouter()
router.register('zones', WarehouseZoneViewSet, basename='warehouse-zone')
router.register('bins', BinLocationViewSet, basename='bin-location')
router.register('pick-tasks', PickTaskViewSet, basename='pick-task')
router.register('cycle-counts', CycleCountViewSet, basename='cycle-count')

# Phase 6 routes
router.register('warehouses', WarehouseViewSet, basename='warehouse')
router.register('packing-stations', PackingStationViewSet, basename='packing-station')
router.register('putaway-tasks', PutawayTaskViewSet, basename='putaway-task')
router.register('operator-shifts', OperatorShiftViewSet, basename='operator-shift')

urlpatterns = router.urls
