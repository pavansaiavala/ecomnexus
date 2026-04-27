from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import IntegrationConfigViewSet, IntegrationLogViewSet, WhatsAppWebhookView

router = DefaultRouter()
router.register('integrations/config', IntegrationConfigViewSet, basename='integration-config')
router.register('integrations/logs', IntegrationLogViewSet, basename='integration-log')

urlpatterns = [
    path('', include(router.urls)),
    path('integrations/whatsapp/webhook/', WhatsAppWebhookView.as_view(), name='whatsapp-webhook'),
]
