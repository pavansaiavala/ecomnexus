"""
Production settings for Ecom Nexus.
All sensitive values come from environment variables via python-decouple.
"""
from .base import *  # noqa: F401, F403
from decouple import config as env_config

DEBUG = False

# ── Security ────────────────────────────────────────────────────────────────
_allowed_hosts = env_config('ALLOWED_HOSTS', default='').split(',')
ALLOWED_HOSTS = [h.strip() for h in _allowed_hosts if h.strip()]

SECURE_SSL_REDIRECT            = True
SECURE_HSTS_SECONDS            = 31536000
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD            = True
SESSION_COOKIE_SECURE          = True
SESSION_COOKIE_HTTPONLY        = True
SESSION_COOKIE_SAMESITE        = 'Strict'
CSRF_COOKIE_SECURE             = True
CSRF_COOKIE_HTTPONLY           = False   # JS must read it for CSRF token
CSRF_COOKIE_SAMESITE           = 'Strict'
SECURE_PROXY_SSL_HEADER        = ('HTTP_X_FORWARDED_PROTO', 'https')
SECURE_CONTENT_TYPE_NOSNIFF    = True
SECURE_BROWSER_XSS_FILTER      = True
SECURE_REFERRER_POLICY         = 'same-origin'
X_FRAME_OPTIONS                = 'DENY'

# SEC-043: CORS — never wildcard in production
CORS_ALLOW_ALL_ORIGINS    = False
CORS_ALLOW_CREDENTIALS    = True
_cors_origins = env_config('CORS_ALLOWED_ORIGINS', default='').split(',')
CORS_ALLOWED_ORIGINS = [o.strip() for o in _cors_origins if o.strip()]

# ── Database ─────────────────────────────────────────────────────────────────
DATABASES = {
    'default': {
        'ENGINE':   'django_tenants.postgresql_backend',
        'NAME':     env_config('DB_NAME',     default='nexus'),
        'USER':     env_config('DB_USER',     default='nexus'),
        'PASSWORD': env_config('DB_PASSWORD'),
        'HOST':     env_config('DB_HOST',     default='localhost'),
        'PORT':     env_config('DB_PORT',     default='5432'),
        'OPTIONS': {
            'sslmode': env_config('DB_SSLMODE', default='prefer'),
        },
        'CONN_MAX_AGE': 60,
    }
}

# ── Caches / Redis ───────────────────────────────────────────────────────────
CACHES = {
    'default': {
        'BACKEND': 'django_redis.cache.RedisCache',
        'LOCATION': env_config('REDIS_URL', default='redis://localhost:6379/0'),
        'OPTIONS': {
            'CLIENT_CLASS': 'django_redis.client.DefaultClient',
            'SOCKET_CONNECT_TIMEOUT': 5,
            'SOCKET_TIMEOUT': 5,
            'RETRY_ON_TIMEOUT': True,
        },
    }
}

# ── Email ────────────────────────────────────────────────────────────────────
EMAIL_BACKEND     = 'django.core.mail.backends.smtp.EmailBackend'
EMAIL_HOST        = env_config('EMAIL_HOST',     default='smtp.gmail.com')
EMAIL_PORT        = env_config('EMAIL_PORT',     default=587, cast=int)
EMAIL_USE_TLS     = True
EMAIL_HOST_USER   = env_config('EMAIL_HOST_USER',   default='')
EMAIL_HOST_PASSWORD = env_config('EMAIL_HOST_PASSWORD', default='')
DEFAULT_FROM_EMAIL = env_config('DEFAULT_FROM_EMAIL', default='noreply@ecomnexus.com')

# ── Logging ──────────────────────────────────────────────────────────────────
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {
        'json': {
            '()': 'pythonjsonlogger.jsonlogger.JsonFormatter',
            'format': '%(asctime)s %(name)s %(levelname)s %(message)s',
        },
    },
    'handlers': {
        'console': {
            'class': 'logging.StreamHandler',
            'formatter': 'json',
        },
    },
    'root': {
        'handlers': ['console'],
        'level': 'INFO',
    },
    'loggers': {
        'django': {'handlers': ['console'], 'level': 'WARNING', 'propagate': False},
        'apps':   {'handlers': ['console'], 'level': 'INFO',    'propagate': False},
        'celery': {'handlers': ['console'], 'level': 'INFO',    'propagate': False},
    },
}

# ── Sentry ───────────────────────────────────────────────────────────────────
SENTRY_DSN = env_config('SENTRY_DSN', default='')
if SENTRY_DSN:
    import sentry_sdk
    from sentry_sdk.integrations.django  import DjangoIntegration
    from sentry_sdk.integrations.celery  import CeleryIntegration
    from sentry_sdk.integrations.redis   import RedisIntegration
    sentry_sdk.init(
        dsn=SENTRY_DSN,
        integrations=[DjangoIntegration(), CeleryIntegration(), RedisIntegration()],
        traces_sample_rate=0.1,
        send_default_pii=False,
        environment='production',
    )

# ── Static / Media ───────────────────────────────────────────────────────────
STATIC_ROOT    = '/app/staticfiles'
STATICFILES_STORAGE = 'whitenoise.storage.CompressedManifestStaticFilesStorage'
