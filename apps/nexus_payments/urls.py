from rest_framework.routers import DefaultRouter

from .views import CODRemittanceViewSet, PaymentLinkViewSet, PaymentViewSet, RefundViewSet

router = DefaultRouter()
router.register('payments', PaymentViewSet, basename='payment')
router.register('refunds', RefundViewSet, basename='refund')
router.register('payment-links', PaymentLinkViewSet, basename='payment-link')
router.register('cod-remittances', CODRemittanceViewSet, basename='cod-remittance')

urlpatterns = router.urls
