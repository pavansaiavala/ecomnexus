from rest_framework.routers import DefaultRouter

from .views import AIOverrideViewSet, TicketViewSet

router = DefaultRouter()
router.register('tickets', TicketViewSet, basename='ticket')
router.register('ai-overrides', AIOverrideViewSet, basename='ai-override')

urlpatterns = router.urls
