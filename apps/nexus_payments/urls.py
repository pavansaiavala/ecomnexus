from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    CashfreeWebhookView,
    CODRemittanceViewSet,
    PaymentLinkViewSet,
    PaymentRefundView,
    PaymentViewSet,
    PhonePeWebhookView,
    RazorpayCreateOrderView,
    RazorpayNewWebhookView,
    RazorpayVerifyView,
    RazorpayWebhookView,
    RefundViewSet,
)

router = DefaultRouter()
router.register('payments', PaymentViewSet, basename='payment')
router.register('refunds', RefundViewSet, basename='refund')
router.register('payment-links', PaymentLinkViewSet, basename='payment-link')
router.register('cod-remittances', CODRemittanceViewSet, basename='cod-remittance')

urlpatterns = [
    # Legacy webhook path (kept for backward compat)
    path('webhooks/razorpay/', RazorpayWebhookView.as_view(), name='razorpay-webhook-legacy'),
    path('webhooks/cashfree/', CashfreeWebhookView.as_view(), name='cashfree-webhook'),
    path('webhooks/phonepe/', PhonePeWebhookView.as_view(), name='phonepe-webhook'),

    # Razorpay payment flow (FIN-080–085)
    path('razorpay/create-order/', RazorpayCreateOrderView.as_view(), name='razorpay-create-order'),
    path('razorpay/verify/', RazorpayVerifyView.as_view(), name='razorpay-verify'),
    path('razorpay/webhook/', RazorpayNewWebhookView.as_view(), name='razorpay-webhook'),

    # Refund endpoint (RET-030)
    path('payments/<uuid:pk>/refund/', PaymentRefundView.as_view(), name='payment-refund'),
] + router.urls
