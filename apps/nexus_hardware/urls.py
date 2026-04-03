from rest_framework.routers import DefaultRouter

from .views import BridgeAgentViewSet, HardwareDeviceViewSet, PrintJobViewSet

router = DefaultRouter()
router.register('devices', HardwareDeviceViewSet, basename='hardware-device')
router.register('print-jobs', PrintJobViewSet, basename='print-job')
router.register('bridge-agents', BridgeAgentViewSet, basename='bridge-agent')

urlpatterns = router.urls
