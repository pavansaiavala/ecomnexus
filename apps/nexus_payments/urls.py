from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    CashfreeWebhookView,
    CODRemittanceViewSet,
    PaymentLinkViewSet,
    PaymentViewSet,
    PhonePeWebhookView,
    RazorpayWebhookView,
    RefundViewSet,
)

router = DefaultRouter()
router.register('payments', PaymentViewSet, basename='payment')
router.register('refunds', RefundViewSet, basename='refund')
router.register('payment-links', PaymentLinkViewSet, basename='payment-link')
router.register('cod-remittances', CODRemittanceViewSet, basename='cod-remittance')

urlpatterns = [
    path('webhooks/razorpay/', RazorpayWebhookView.as_view(), name='razorpay-webhook'),
    path('webhooks/cashfree/', CashfreeWebhookView.as_view(), name='cashfree-webhook'),
    path('webhooks/phonepe/', PhonePeWebhookView.as_view(), name='phonepe-webhook'),
] + router.urls
