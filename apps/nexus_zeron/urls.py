from rest_framework.routers import DefaultRouter

from .views import ZeronPromptViewSet, ZeronTaskViewSet

router = DefaultRouter()
router.register('tasks', ZeronTaskViewSet, basename='zeron-task')
router.register('prompts', ZeronPromptViewSet, basename='zeron-prompt')

urlpatterns = router.urls
