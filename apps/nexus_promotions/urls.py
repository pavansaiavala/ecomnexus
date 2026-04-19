from rest_framework.routers import DefaultRouter

from .views import CouponRedemptionViewSet, CouponViewSet

router = DefaultRouter()
router.register('coupons', CouponViewSet, basename='coupon')
router.register('redemptions', CouponRedemptionViewSet, basename='coupon-redemption')

urlpatterns = router.urls
