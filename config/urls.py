from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from apps.nexus_core.views import GlobalSearchView, HealthCheckView, SentryTestView
from apps.nexus_core.observability.views import MetricsView
from apps.nexus_core.health import health, readiness

urlpatterns = [
    path('', include('django_prometheus.urls')),
    path('health/', health, name='liveness'),
    path('ready/', readiness, name='readiness'),
    path('api/health/', HealthCheckView.as_view(), name='health-check'),
    path('api/health/sentry-test/', SentryTestView.as_view(), name='sentry-test'),
    path('api/metrics/', MetricsView.as_view(), name='prometheus-metrics'),
    path('django-admin/', admin.site.urls),
    path('api/auth/', include('apps.nexus_core.auth_urls')),
    path('api/compliance/', include('apps.nexus_core.compliance.urls')),
    path('api/', include('apps.nexus_core.urls')),
    path('api/', include('apps.nexus_products.urls')),
    path('api/', include('apps.nexus_import.urls')),
    path('api/', include('apps.nexus_customers.urls')),
    path('api/inventory/', include('apps.nexus_inventory.urls')),
    path('api/', include('apps.nexus_payments.urls')),
    path('api/', include('apps.nexus_notifications.urls')),
    path('api/orders/', include('apps.nexus_orders.urls')),
    path('api/logistics/', include('apps.nexus_logistics.urls')),
    path('api/zeron/', include('apps.nexus_zeron.urls')),
    path('api/', include('apps.nexus_tickets.urls')),
    path('api/finance/', include('apps.nexus_finance.urls')),
    path('api/marketplace/', include('apps.nexus_marketplace.urls')),
    path('api/erp/', include('apps.nexus_erp.urls')),
    path('api/engagement/', include('apps.nexus_engagement.urls')),
    path('api/wms/', include('apps.nexus_wms.urls')),
    path('api/pos/', include('apps.nexus_pos.urls')),
    path('api/warranty/', include('apps.nexus_warranty.urls')),
    path('api/custom-products/', include('apps.nexus_custom_products.urls')),
    path('api/b2b/', include('apps.nexus_b2b.urls')),
    path('api/hardware/', include('apps.nexus_hardware.urls')),
    path('api/', include('apps.nexus_returns.urls')),
    path('api/fast-commerce/', include('apps.nexus_fast_commerce.urls')),
    path('api/vendors/', include('apps.nexus_vendors.urls')),
    path('api/promotions/', include('apps.nexus_promotions.urls')),
    path('api/v1/bridges/', include('apps.nexus_bridges.urls')),
    path('api/onboarding/', include('apps.nexus_onboarding.urls')),
    path('api/channels/', include('apps.nexus_channels.urls')),
    path('api/', include('apps.nexus_integrations.urls')),
    path('api/search/', GlobalSearchView.as_view(), name='global-search'),
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path('api/docs/', SpectacularSwaggerView.as_view(url_name='schema'), name='swagger-ui'),
]
