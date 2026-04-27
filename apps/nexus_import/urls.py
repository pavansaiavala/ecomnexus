from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import GTINLookupView, ProductImportViewSet

router = DefaultRouter()
router.register('import', ProductImportViewSet, basename='product-import')

urlpatterns = [
    *router.urls,
    path('import/gtin/<str:gtin>/', GTINLookupView.as_view(), name='gtin-lookup'),
]
