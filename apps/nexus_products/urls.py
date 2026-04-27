from rest_framework.routers import DefaultRouter

from .views import (
    ProductAttributeViewSet,
    ProductBundleViewSet,
    ProductCategoryViewSet,
    ProductImageViewSet,
    ProductVariantViewSet,
    ProductViewSet,
)

router = DefaultRouter()
router.register('products', ProductViewSet, basename='product')
router.register('product-variants', ProductVariantViewSet, basename='product-variant')
router.register('product-categories', ProductCategoryViewSet, basename='product-category')
router.register('product-attributes', ProductAttributeViewSet, basename='product-attribute')
router.register('product-images', ProductImageViewSet, basename='product-image')
router.register('products/bundles', ProductBundleViewSet, basename='product-bundle')

urlpatterns = router.urls
