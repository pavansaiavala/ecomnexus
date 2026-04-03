from rest_framework.routers import DefaultRouter

from .views import (
    AutomationFlowViewSet,
    CampaignViewSet,
    CustomerLoyaltyViewSet,
    LoyaltyProgramViewSet,
    LoyaltyTransactionViewSet,
    ReferralCodeViewSet,
)

router = DefaultRouter()
router.register('loyalty-programs', LoyaltyProgramViewSet, basename='loyalty-program')
router.register('customer-loyalty', CustomerLoyaltyViewSet, basename='customer-loyalty')
router.register('loyalty-transactions', LoyaltyTransactionViewSet, basename='loyalty-transaction')
router.register('campaigns', CampaignViewSet, basename='campaign')
router.register('automation-flows', AutomationFlowViewSet, basename='automation-flow')
router.register('referral-codes', ReferralCodeViewSet, basename='referral-code')

urlpatterns = router.urls
