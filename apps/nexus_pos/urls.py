from rest_framework.routers import DefaultRouter

from .views import ClickCollectOrderViewSet, POSSaleViewSet, POSSessionViewSet

router = DefaultRouter()
router.register('sessions', POSSessionViewSet, basename='pos-session')
router.register('sales', POSSaleViewSet, basename='pos-sale')
router.register('click-collect', ClickCollectOrderViewSet, basename='click-collect')

urlpatterns = router.urls
