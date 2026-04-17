from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import ZeronChatView, ZeronGrowthInsightsView, ZeronPromptViewSet, ZeronTaskViewSet

router = DefaultRouter()
router.register('tasks', ZeronTaskViewSet, basename='zeron-task')
router.register('prompts', ZeronPromptViewSet, basename='zeron-prompt')

urlpatterns = router.urls + [
    path('chat/', ZeronChatView.as_view(), name='zeron-chat'),
    path('growth-insights/', ZeronGrowthInsightsView.as_view(), name='zeron-growth-insights'),
]
