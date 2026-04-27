"""
Base settings for Ecom Nexus platform.
"""
import os
from datetime import timedelta
from pathlib import Path

import sentry_sdk
from celery.schedules import crontab
from decouple import config

BASE_DIR = Path(__file__).resolve().parent.parent.parent

SECRET_KEY = config('SECRET_KEY')  # Raises ImproperlyConfigured if not set — intentional

DEBUG = config('DEBUG', default=False, cast=bool)

ALLOWED_HOSTS = config('ALLOWED_HOSTS', default='localhost,127.0.0.1').split(',')

# --- Tenancy ---
DATABASE_ROUTERS = ['django_tenants.routers.TenantSyncRouter']

DATABASES = {
    'default': {
        'ENGINE': 'django_tenants.postgresql_backend',
        'NAME': config('DB_NAME', default='nexus'),
        'USER': config('DB_USER', default='nexus'),
        'PASSWORD': config('DB_PASSWORD', default='nexusdev'),
        'HOST': config('DB_HOST', default='localhost'),
        'PORT': config('DB_PORT', default='5432'),
    }
}

TENANT_MODEL = 'nexus_core.Tenant'
TENANT_DOMAIN_MODEL = 'nexus_core.Domain'

SHARED_APPS = [
    'django_tenants',
    'django_prometheus',
    'django.contrib.contenttypes',
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'rest_framework',
    'rest_framework_simplejwt',
    'rest_framework_simplejwt.token_blacklist',
    'corsheaders',
    'csp',
    'drf_spectacular',
    'django_filters',
    'mptt',
    'apps.nexus_core',
    'apps.nexus_products',
    'apps.nexus_customers',
    'apps.nexus_inventory',
    'apps.nexus_payments',
    'apps.nexus_notifications',
    'apps.nexus_orders',
    'apps.nexus_logistics',
    'apps.nexus_zeron',
    'apps.nexus_tickets',
    'apps.nexus_finance',
    'apps.nexus_marketplace',
    'apps.nexus_erp',
    'apps.nexus_engagement',
    'apps.nexus_wms',
    'apps.nexus_pos',
    'apps.nexus_warranty',
    'apps.nexus_custom_products',
    'apps.nexus_b2b',
    'apps.nexus_hardware',
    'apps.nexus_returns',
    'apps.nexus_fast_commerce',
    'apps.nexus_vendors',
    'apps.nexus_promotions',
    'apps.nexus_channels',
    'apps.nexus_bridges',
    'apps.nexus_onboarding',
    'apps.nexus_import',
    'apps.nexus_integrations',
    'django_celery_beat',
]

TENANT_APPS = [
    'django.contrib.contenttypes',
    'apps.nexus_core',
    'apps.nexus_products',
    'apps.nexus_customers',
    'apps.nexus_inventory',
    'apps.nexus_payments',
    'apps.nexus_notifications',
    'apps.nexus_orders',
    'apps.nexus_logistics',
    'apps.nexus_zeron',
    'apps.nexus_tickets',
    'apps.nexus_finance',
    'apps.nexus_marketplace',
    'apps.nexus_erp',
    'apps.nexus_engagement',
    'apps.nexus_wms',
    'apps.nexus_pos',
    'apps.nexus_warranty',
    'apps.nexus_custom_products',
    'apps.nexus_b2b',
    'apps.nexus_hardware',
    'apps.nexus_returns',
    'apps.nexus_fast_commerce',
    'apps.nexus_vendors',
    'apps.nexus_promotions',
    'apps.nexus_channels',
    'apps.nexus_bridges',
    'apps.nexus_import',
    'apps.nexus_integrations',
]

INSTALLED_APPS = list(SHARED_APPS) + [
    app for app in TENANT_APPS if app not in SHARED_APPS
]

MIDDLEWARE = [
    'django_prometheus.middleware.PrometheusBeforeMiddleware',
    'django_tenants.middleware.main.TenantMainMiddleware',
    'apps.nexus_core.middleware.NexusTenantMiddleware',
    'apps.nexus_core.middleware.XSSQueryStringMiddleware',
    'apps.nexus_core.middleware.idempotency.IdempotencyMiddleware',
    'apps.nexus_core.middleware.request_context.RequestContextMiddleware',
    'apps.nexus_core.middleware.ApiUsageLoggingMiddleware',
    'apps.nexus_core.middleware.metrics.MetricsMiddleware',
    'apps.nexus_core.middleware.session_fingerprint.SessionFingerprintMiddleware',
    'apps.nexus_core.services.rate_limit_middleware.RateLimitMiddleware',
    'django.middleware.security.SecurityMiddleware',
    'csp.middleware.CSPMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
    'django_prometheus.middleware.PrometheusAfterMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'
ASGI_APPLICATION = 'config.routing.application'

AUTH_USER_MODEL = 'nexus_core.User'

# --- Password validation ---
AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator'},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

# --- REST Framework ---
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'apps.nexus_core.cookie_jwt_authentication.CookieJWTAuthentication',
        'rest_framework_simplejwt.authentication.JWTAuthentication',
        'apps.nexus_core.api_key_auth.ApiKeyAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticated',
    ],
    'DEFAULT_PAGINATION_CLASS': 'rest_framework.pagination.PageNumberPagination',
    'PAGE_SIZE': 50,
    'DEFAULT_FILTER_BACKENDS': [
        'django_filters.rest_framework.DjangoFilterBackend',
        'rest_framework.filters.SearchFilter',
        'rest_framework.filters.OrderingFilter',
    ],
    'DEFAULT_SCHEMA_CLASS': 'drf_spectacular.openapi.AutoSchema',
    'DEFAULT_THROTTLE_CLASSES': [
        'rest_framework.throttling.ScopedRateThrottle',
    ],
    'DEFAULT_THROTTLE_RATES': {
        'login': '10/min',
        'password_reset': '5/hour',
        'search': '60/min',
        'order_create': '100/min',
        'product_create': '30/min',
        'customer_create': '60/min',
        'webhook_inbound': '1000/min',
        'bridge_webhook_inbound': '1200/min',
        'bridge_api': '600/min',
        'default': '600/min',
    },
    'EXCEPTION_HANDLER': 'apps.nexus_core.utils.exception_handler.nexus_exception_handler',
}

SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(minutes=15),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=7),
    'ROTATE_REFRESH_TOKENS': True,
    'BLACKLIST_AFTER_ROTATION': True,
    'TOKEN_OBTAIN_SERIALIZER': 'apps.nexus_core.serializers.NexusTokenObtainPairSerializer',
}

# --- Cache ---
CACHES = {
    'default': {
        'BACKEND': 'django_redis.cache.RedisCache',
        'LOCATION': config('REDIS_URL', default='redis://localhost:6379/0'),
        'OPTIONS': {'CLIENT_CLASS': 'django_redis.client.DefaultClient'},
    }
}

# --- Celery ---
CELERY_BROKER_URL = config('REDIS_URL', default='redis://localhost:6379/0')
CELERY_RESULT_BACKEND = config('REDIS_URL', default='redis://localhost:6379/0')
CELERY_TASK_SERIALIZER = 'json'
CELERY_RESULT_SERIALIZER = 'json'
CELERY_ACCEPT_CONTENT = ['json']
CELERY_TIMEZONE = 'Asia/Kolkata'
CELERY_ENABLE_UTC = True
CELERY_TASK_TRACK_STARTED = True
CELERY_TASK_TIME_LIMIT = 300

# Celery Beat Schedule
CELERY_BEAT_SCHEDULE = {
    # Orders — auto cancel unpaid prepaid orders every 30 min
    'auto-cancel-unpaid-orders': {
        'task': 'apps.nexus_orders.tasks.auto_cancel_unpaid_orders',
        'schedule': crontab(minute='*/30'),
    },
    # Customers — recompute RFM scores nightly at 2am
    'recompute-rfm-nightly': {
        'task': 'apps.nexus_customers.tasks.recompute_all_rfm_scores',
        'schedule': crontab(hour=2, minute=0),
    },
    # Logistics — sync tracking for all in-transit shipments every 2h
    'batch-sync-tracking': {
        'task': 'apps.nexus_logistics.tasks.batch_sync_tracking',
        'schedule': crontab(minute=0, hour='*/2'),
    },
    # Marketplace — sync orders and fees every 15 min
    'sync-marketplace-orders': {
        'task': 'apps.nexus_marketplace.tasks.sync_all_platforms',
        'schedule': crontab(minute='*/15'),
    },
    # Finance — calculate daily P&L at 1am
    'daily-pnl-calculation': {
        'task': 'apps.nexus_marketplace.tasks.calculate_daily_pnl',
        'schedule': crontab(hour=1, minute=0),
    },
    # Phase 2: Workflow Engine — fan out event bus consumption every 10 seconds
    'workflow-event-bus-fan-out': {
        'task': 'apps.nexus_core.tasks.fan_out_event_bus_consumers',
        'schedule': 10.0,  # seconds (not crontab — every 10 seconds)
    },
    # Phase 2: Workflow Engine — sweep old rule versions weekly Sunday 04:00
    'sweep-old-workflow-versions': {
        'task': 'apps.nexus_core.tasks.sweep_old_workflow_versions',
        'schedule': crontab(day_of_week=0, hour=4, minute=0),
    },
    # Phase 3: Audit Logs — retention sweep weekly Sunday 03:00 UTC
    'sweep-audit-logs': {
        'task': 'apps.nexus_core.tasks.sweep_audit_logs',
        'schedule': crontab(day_of_week=0, hour=3, minute=0),
    },
    # Phase 4: Inventory — check reorder rules every 15 minutes
    'check-reorder-rules': {
        'task': 'apps.nexus_inventory.tasks.check_reorder_rules',
        'schedule': crontab(minute='*/15'),
    },
    # Phase 4: Inventory — nightly stock balance reconciliation at 01:00
    'reconcile-stock-balances': {
        'task': 'apps.nexus_inventory.tasks.reconcile_stock_balances',
        'schedule': crontab(hour=1, minute=0),
    },
    # Phase 5: SLA — evaluate approaching/breached deadlines every 5 minutes
    'evaluate-sla-breaches': {
        'task': 'apps.nexus_orders.tasks.evaluate_sla_breaches',
        'schedule': crontab(minute='*/5'),
    },
    # Phase 6: WMS — wave planning for batch picking every 15 minutes
    'plan-waves': {
        'task': 'apps.nexus_wms.tasks.plan_waves',
        'schedule': crontab(minute='*/15'),
    },
    # Phase 9: Logistics — poll carrier tracking every 4 hours
    'poll-carrier-tracking': {
        'task': 'apps.nexus_logistics.tasks.poll_carrier_tracking',
        'schedule': crontab(minute=0, hour='*/4'),
    },
    # Phase 10: Vendors — compute vendor performance ratings nightly at 02:30
    'vendor-performance-ratings': {
        'task': 'apps.nexus_vendors.tasks.compute_vendor_performance_ratings',
        'schedule': crontab(hour=2, minute=30),
    },
    # Phase 17: Warranty — check expiry alerts daily at 07:00
    'check-expiry-alerts': {
        'task': 'apps.nexus_warranty.tasks.check_expiry_alerts',
        'schedule': crontab(hour=7, minute=0),
    },
    # Phase 17: Hardware — sweep offline bridge agents every 2 minutes
    'sweep-offline-bridge-agents': {
        'task': 'apps.nexus_hardware.tasks.sweep_offline_bridge_agents',
        'schedule': crontab(minute='*/2'),
    },
    # Phase 7: B2B — payment due alerts daily at 08:00
    'b2b-payment-due-alerts': {
        'task': 'apps.nexus_b2b.tasks.check_b2b_payment_due_alerts',
        'schedule': crontab(hour=8, minute=0),
    },
    # Phase 13: Customers — recompute segments nightly at 02:15
    'recompute-segments': {
        'task': 'apps.nexus_customers.tasks.recompute_all_segments',
        'schedule': crontab(hour=2, minute=15),
    },
    # Phase 11: Marketplace — check channel health every 5 minutes
    'check-channel-health': {
        'task': 'apps.nexus_marketplace.tasks.check_channel_health',
        'schedule': crontab(minute='*/5'),
    },
    # Phase 20: Dashboard — refresh KPI snapshots every 5 minutes
    'refresh-kpi-snapshots': {
        'task': 'apps.nexus_finance.tasks.refresh_kpi_snapshots',
        'schedule': crontab(minute='*/5'),
    },
    # Finance — evaluate scheduled reports every 15 minutes
    'schedule-reports': {
        'task': 'apps.nexus_finance.tasks.schedule_reports',
        'schedule': crontab(minute='*/15'),
    },
    # Promotions — expire coupons past valid_until every hour
    'expire-coupons': {
        'task': 'apps.nexus_promotions.tasks.expire_coupons',
        'schedule': crontab(minute=0),  # every hour at :00
    },
    # Engagement — expire loyalty points daily at 02:00
    'expire-loyalty-points': {
        'task': 'apps.nexus_engagement.tasks.expire_all_tenant_loyalty_points',
        'schedule': crontab(hour=2, minute=0),
    },
    # Engagement — review loyalty tiers daily at 03:00
    'review-loyalty-tiers': {
        'task': 'apps.nexus_engagement.tasks.review_all_tenant_loyalty_tiers',
        'schedule': crontab(hour=3, minute=0),
    },
    # B2B Finance — consolidate B2B invoices on 1st of each month at 04:00
    'consolidate-b2b-invoices': {
        'task': 'apps.nexus_b2b.tasks.consolidate_all_tenant_b2b_invoices',
        'schedule': crontab(day_of_month=1, hour=4, minute=0),
    },
    # Phase 2.4: Finance — nightly HSN AI classifier sweep at 03:15 IST
    'classify-products-nightly': {
        'task': 'apps.nexus_finance.tasks.classify_products_nightly',
        'schedule': crontab(hour=3, minute=15),
    },
    # Phase 2.7: Reconcile IRN status against GSTN for PENDING_IRN > 1h.
    # Catches submissions that succeeded on GSTN's side but whose ack
    # never reached us (e.g., our side was down mid-call).
    'reconcile-irn-status': {
        'task': 'apps.nexus_finance.tasks.reconcile_irn_status',
        'schedule': crontab(hour=4, minute=5),
    },
}

# --- Channels ---
CHANNEL_LAYERS = {
    'default': {
        'BACKEND': 'channels_redis.core.RedisChannelLayer',
        'CONFIG': {'hosts': [config('REDIS_URL', default='redis://localhost:6379/1')]},
    }
}

# --- Internationalization ---
LANGUAGE_CODE = 'en-us'
USE_TZ = True
TIME_ZONE = 'UTC'
USE_I18N = True
USE_L10N = True

# --- Static files ---
STATIC_URL = '/static/'
STATIC_ROOT = os.path.join(BASE_DIR, 'staticfiles')
STATICFILES_STORAGE = 'whitenoise.storage.CompressedManifestStaticFilesStorage'

# --- Default primary key ---
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# --- External services ---
KAFKA_BOOTSTRAP_SERVERS = config('KAFKA_BOOTSTRAP_SERVERS', default='localhost:9092')
OLLAMA_BASE_URL = config('OLLAMA_BASE_URL', default='http://localhost:11434')
FLOWISE_BASE_URL = config('FLOWISE_BASE_URL', default='http://localhost:3001')

# --- ChromaDB ---
CHROMADB_PERSIST_DIR = config('CHROMADB_PERSIST_DIR', default='/var/lib/nexus/chromadb')

# --- MinIO / S3 object storage ---
MINIO_ENDPOINT_URL  = config('MINIO_ENDPOINT_URL',  default='')
MINIO_ACCESS_KEY    = config('MINIO_ACCESS_KEY',     default='')
MINIO_SECRET_KEY    = config('MINIO_SECRET_KEY',     default='')
MINIO_BUCKET_NAME   = config('MINIO_BUCKET_NAME',    default='nexus-files')

# --- CORS ---
# SEC-043: Never use wildcard — always an explicit list from environment
CORS_ALLOW_ALL_ORIGINS = False
CORS_ALLOWED_ORIGINS = [
    o.strip()
    for o in config(
        'CORS_ALLOWED_ORIGINS',
        default='http://localhost:3000,http://localhost:8000',
    ).split(',')
    if o.strip()
]
CORS_ALLOW_CREDENTIALS = True

# --- Security headers (SEC-043, SEC-044) ---
SECURE_BROWSER_XSS_FILTER = True
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = 'DENY'
SECURE_REFERRER_POLICY = 'same-origin'
SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
SECURE_HSTS_SECONDS = 31536000          # 1 year
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SECURE_SSL_REDIRECT = config('SECURE_SSL_REDIRECT', default=True, cast=bool)

# --- Cookie security (SEC-041) ---
SESSION_COOKIE_SECURE = True
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = 'Strict'
CSRF_COOKIE_SECURE = True
CSRF_COOKIE_HTTPONLY = False  # Must be readable by JS for CSRF token submission
CSRF_COOKIE_SAMESITE = 'Strict'

# --- Content Security Policy (django-csp 4.x format) ---
#
# Production tightens style-src to remove 'unsafe-inline' and adopts a
# nonce-based approach (front-end must read the CSP-Nonce response header
# and attach it to any inline <style>/<script>). Development keeps
# unsafe-inline because Vite dev server injects inline styles.
_CSP_PROD = (config('DJANGO_ENV', default='development') or '').lower() == 'production'

CONTENT_SECURITY_POLICY = {
    'DIRECTIVES': {
        'default-src': ("'self'",),
        'script-src': ("'self'",),
        'style-src': ("'self'",) if _CSP_PROD else ("'self'", "'unsafe-inline'"),
        'style-src-elem': ("'self'",) if _CSP_PROD else ("'self'", "'unsafe-inline'"),
        'img-src': ("'self'", 'data:', 'https:', 'blob:'),
        'font-src': ("'self'", 'https:'),
        'connect-src': ("'self'", 'wss:'),
        'frame-ancestors': ("'none'",),
        'base-uri': ("'self'",),
        'form-action': ("'self'",),
        'object-src': ("'none'",),
        'upgrade-insecure-requests': True if _CSP_PROD else [],
    },
    'INCLUDE_NONCE_IN': ['script-src', 'style-src'] if _CSP_PROD else [],
}

# --- Upload size limits ---
FILE_UPLOAD_MAX_MEMORY_SIZE = 10 * 1024 * 1024   # 10 MB
DATA_UPLOAD_MAX_MEMORY_SIZE = 10 * 1024 * 1024   # 10 MB

# --- DRF Spectacular ---
SPECTACULAR_SETTINGS = {
    'TITLE':       'Ecom Nexus API',
    'DESCRIPTION': 'Commerce Operations & Intelligence Platform — Multi-tenant SaaS API',
    'VERSION':     '1.0.0',
    'SERVE_INCLUDE_SCHEMA': False,
    'SECURITY': [{'BearerAuth': []}],
    'COMPONENTS': {
        'securitySchemes': {
            'BearerAuth': {'type': 'http', 'scheme': 'bearer', 'bearerFormat': 'JWT or ApiKey'},
        }
    },
    'SWAGGER_UI_SETTINGS': {
        'persistAuthorization': True,
        'displayRequestDuration': True,
    },
    'ENUM_GENERATE_CHOICE_DESCRIPTION': False,
    'POSTPROCESSING_HOOKS': [
        'drf_spectacular.hooks.postprocess_schema_enums',
    ],
}

# ── Observability ─────────────────────────────────────────────────────────────
PROMETHEUS_EXPORT_MIGRATIONS = False  # don't export migration counts

# OpenTelemetry (optional; set NEXUS_OTEL_ENABLED=True to activate)
NEXUS_OTEL_ENABLED = config('NEXUS_OTEL_ENABLED', default=False, cast=bool)
OTEL_SERVICE_NAME = os.environ.get('OTEL_SERVICE_NAME', config('OTEL_SERVICE_NAME', default='nexus-api'))
OTEL_EXPORTER = config('OTEL_EXPORTER', default='none')  # otlp | console | none
OTEL_EXPORTER_OTLP_ENDPOINT = os.environ.get(
    'OTEL_EXPORTER_OTLP_ENDPOINT',
    config('OTEL_EXPORTER_OTLP_ENDPOINT', default='http://localhost:4317'),
)

# --- Sentry ---
sentry_sdk.init(
    dsn=config('SENTRY_DSN', default=''),
    traces_sample_rate=0.1,
    environment=config('DJANGO_ENV', default='development'),
)

# --- Structured JSON logging ---
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {
        'json': {
            '()': 'apps.nexus_core.observability.logging.NexusJsonFormatter',
            'format': '%(ts)s %(level)s %(name)s %(message)s',
        },
        'plain': {
            'format': '%(asctime)s [%(levelname)s] %(name)s: %(message)s',
        },
    },
    'handlers': {
        'console': {
            'class': 'logging.StreamHandler',
            'formatter': 'json' if config('DJANGO_ENV', default='development').lower() == 'production' else 'plain',
        },
    },
    'loggers': {
        '': {'handlers': ['console'], 'level': config('DJANGO_LOG_LEVEL', default='INFO')},
        'nexus': {'handlers': ['console'], 'level': 'INFO', 'propagate': False},
        'nexus.webhooks': {'handlers': ['console'], 'level': 'INFO', 'propagate': False},
        'nexus.security': {'handlers': ['console'], 'level': 'INFO', 'propagate': False},
        'django.db.backends': {'handlers': ['console'], 'level': 'WARNING'},
    },
}
