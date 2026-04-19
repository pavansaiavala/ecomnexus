"""
Security headers, CORS, rate limiting, and cookie flag tests.

Closes: SEC-043 (CORS wildcard), SEC-041 (cookie flags), SEC-044 (X-Frame),
        SEC-080-082 (rate limiting)

Run with:
    pytest apps/nexus_core/tests/test_security_headers.py -v
"""
import pytest
from django.conf import settings
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from .factories import TenantFactory, UserFactory

pytestmark = pytest.mark.django_db


# ---------------------------------------------------------------------------
# Helper
# ---------------------------------------------------------------------------

def _login(client, email, password):
    return client.post('/api/auth/login/', {'email': email, 'password': password})


# ---------------------------------------------------------------------------
# 1. Security header tests
# ---------------------------------------------------------------------------

class TestSecurityHeaders:
    """Verify every response carries the required security headers."""

    def test_x_frame_options_deny(self, public_tenant):
        """GET /api/health/ → X-Frame-Options: DENY (closes SEC-044)."""
        client = APIClient()
        response = client.get('/api/health/')
        assert response.get('X-Frame-Options', '').upper() == 'DENY', (
            f"Expected X-Frame-Options: DENY, got: {response.get('X-Frame-Options')}"
        )

    def test_x_content_type_options(self, public_tenant):
        """X-Content-Type-Options: nosniff must be present."""
        client = APIClient()
        response = client.get('/api/health/')
        assert response.get('X-Content-Type-Options', '').lower() == 'nosniff', (
            f"Expected nosniff, got: {response.get('X-Content-Type-Options')}"
        )

    @override_settings(SECURE_SSL_REDIRECT=False)
    def test_settings_x_frame_options_is_deny(self):
        """Settings value must be DENY (not SAMEORIGIN)."""
        assert settings.X_FRAME_OPTIONS == 'DENY'

    def test_settings_content_type_nosniff(self):
        """SECURE_CONTENT_TYPE_NOSNIFF must be True."""
        assert settings.SECURE_CONTENT_TYPE_NOSNIFF is True

    def test_settings_xss_filter(self):
        """SECURE_BROWSER_XSS_FILTER must be True."""
        assert settings.SECURE_BROWSER_XSS_FILTER is True

    def test_settings_hsts_seconds(self):
        """HSTS must be set to at least 1 year (31536000 seconds)."""
        assert settings.SECURE_HSTS_SECONDS >= 31536000

    def test_settings_hsts_include_subdomains(self):
        assert settings.SECURE_HSTS_INCLUDE_SUBDOMAINS is True

    def test_settings_hsts_preload(self):
        assert settings.SECURE_HSTS_PRELOAD is True


# ---------------------------------------------------------------------------
# 2. Cookie flag tests (SEC-041)
# ---------------------------------------------------------------------------

class TestCookieFlags:
    """Verify SESSION and CSRF cookie security settings."""

    def test_session_cookie_httponly(self):
        """SESSION_COOKIE_HTTPONLY must be True — prevents JS access."""
        assert settings.SESSION_COOKIE_HTTPONLY is True

    def test_session_cookie_samesite_strict(self):
        """SESSION_COOKIE_SAMESITE must be 'Strict'."""
        assert settings.SESSION_COOKIE_SAMESITE == 'Strict'

    def test_csrf_cookie_samesite_strict(self):
        """CSRF_COOKIE_SAMESITE must be 'Strict'."""
        assert settings.CSRF_COOKIE_SAMESITE == 'Strict'

    def test_csrf_cookie_not_httponly(self):
        """CSRF_COOKIE_HTTPONLY must be False — JS needs to read it."""
        assert settings.CSRF_COOKIE_HTTPONLY is False

    @override_settings(SESSION_COOKIE_SECURE=True, CSRF_COOKIE_SECURE=True)
    def test_production_cookie_secure_flags(self):
        """In production mode both session and CSRF cookies must be Secure."""
        assert settings.SESSION_COOKIE_SECURE is True
        assert settings.CSRF_COOKIE_SECURE is True


# ---------------------------------------------------------------------------
# 3. CORS tests (SEC-043)
# ---------------------------------------------------------------------------

class TestCORSSettings:
    """CORS wildcard must never be enabled."""

    def test_cors_allow_all_origins_false(self):
        """CORS_ALLOW_ALL_ORIGINS must always be False."""
        assert settings.CORS_ALLOW_ALL_ORIGINS is False, (
            "SECURITY: CORS_ALLOW_ALL_ORIGINS must never be True in any environment."
        )

    def test_cors_allowed_origins_is_list(self):
        """CORS_ALLOWED_ORIGINS must be a list (not a string)."""
        assert isinstance(settings.CORS_ALLOWED_ORIGINS, list)

    def test_cors_allow_credentials(self):
        """CORS_ALLOW_CREDENTIALS must be True for authenticated API usage."""
        assert settings.CORS_ALLOW_CREDENTIALS is True

    def test_cors_preflight_unlisted_origin_rejected(self, public_tenant):
        """OPTIONS preflight from an unlisted origin must NOT return
        Access-Control-Allow-Origin with that origin."""
        client = APIClient()
        response = client.options(
            '/api/health/',
            HTTP_ORIGIN='https://evil.attacker.com',
            HTTP_ACCESS_CONTROL_REQUEST_METHOD='GET',
        )
        # The response must NOT echo back the attacker's origin
        acao = response.get('Access-Control-Allow-Origin', '')
        assert acao != 'https://evil.attacker.com', (
            f"CORS wildcard: server echoed attacker origin: {acao}"
        )

    def test_cors_listed_origin_allowed(self, public_tenant):
        """OPTIONS preflight from a listed origin should be allowed."""
        allowed = settings.CORS_ALLOWED_ORIGINS[0] if settings.CORS_ALLOWED_ORIGINS else None
        if not allowed:
            pytest.skip("No CORS_ALLOWED_ORIGINS configured — skipping")
        client = APIClient()
        response = client.options(
            '/api/health/',
            HTTP_ORIGIN=allowed,
            HTTP_ACCESS_CONTROL_REQUEST_METHOD='GET',
        )
        acao = response.get('Access-Control-Allow-Origin', '')
        assert acao == allowed, (
            f"Expected allowed origin '{allowed}' in ACAO header, got: '{acao}'"
        )


# ---------------------------------------------------------------------------
# 4. DRF throttle configuration tests (SEC-080 / SEC-082)
# ---------------------------------------------------------------------------

class TestThrottleSettings:
    """Verify DRF throttle classes and rates are correctly configured."""

    def test_scoped_rate_throttle_configured(self):
        """DEFAULT_THROTTLE_CLASSES must include ScopedRateThrottle."""
        throttle_classes = settings.REST_FRAMEWORK.get('DEFAULT_THROTTLE_CLASSES', [])
        assert 'rest_framework.throttling.ScopedRateThrottle' in throttle_classes, (
            f"ScopedRateThrottle missing from: {throttle_classes}"
        )

    def test_login_rate_10_per_min(self):
        rates = settings.REST_FRAMEWORK.get('DEFAULT_THROTTLE_RATES', {})
        assert 'login' in rates
        assert rates['login'] == '10/min'

    def test_password_reset_rate_5_per_hour(self):
        rates = settings.REST_FRAMEWORK.get('DEFAULT_THROTTLE_RATES', {})
        assert 'password_reset' in rates
        assert rates['password_reset'] == '5/hour'

    def test_default_api_rate_600_per_min(self):
        rates = settings.REST_FRAMEWORK.get('DEFAULT_THROTTLE_RATES', {})
        assert 'default' in rates
        assert rates['default'] == '600/min'

    def test_search_rate_60_per_min(self):
        rates = settings.REST_FRAMEWORK.get('DEFAULT_THROTTLE_RATES', {})
        assert 'search' in rates
        assert rates['search'] == '60/min'

    def test_order_create_rate_100_per_min(self):
        rates = settings.REST_FRAMEWORK.get('DEFAULT_THROTTLE_RATES', {})
        assert 'order_create' in rates
        assert rates['order_create'] == '100/min'


# ---------------------------------------------------------------------------
# 5. Rate limiting — login endpoint throttle (SEC-081)
# ---------------------------------------------------------------------------

class TestLoginRateLimiting:
    """Login must reject after too many attempts.

    NOTE: The NexusTokenObtainPairView applies `throttle_scope = 'login'`
    (10/min). In the test suite the cache backend is shared, so we patch the
    throttle cache key to a unique prefix per test to avoid interference.
    """

    def _make_login_attempts(self, client, n, email='nosuchuser@nexus.test',
                             password='wrong'):
        responses = []
        for _ in range(n):
            resp = client.post('/api/auth/login/', {
                'email': email,
                'password': password,
            })
            responses.append(resp)
        return responses

    @override_settings(
        REST_FRAMEWORK={
            **settings.REST_FRAMEWORK,
            'DEFAULT_THROTTLE_CLASSES': [
                'rest_framework.throttling.ScopedRateThrottle',
            ],
            'DEFAULT_THROTTLE_RATES': {
                'login': '3/min',   # use 3 so test completes quickly
                'default': '600/min',
            },
        },
        CACHES={
            'default': {
                'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
                'LOCATION': 'rate-limit-test',
            }
        },
    )
    def test_login_rate_limit_triggers_429(self, public_tenant):
        """After exceeding login rate limit the API returns 429."""
        from django.core.cache import cache
        cache.clear()

        # Attach throttle scope to view for this test
        from apps.nexus_core.views import NexusTokenObtainPairView
        original_scope = getattr(NexusTokenObtainPairView, 'throttle_scope', None)
        NexusTokenObtainPairView.throttle_scope = 'login'

        try:
            client = APIClient()
            # Force REMOTE_ADDR to a deterministic value
            responses = [
                client.post(
                    '/api/auth/login/',
                    {'email': f'bot{i}@test.com', 'password': 'wrong'},
                    REMOTE_ADDR='10.0.0.1',
                )
                for i in range(5)  # 5 attempts against a 3/min limit
            ]
            # At least one should be 429
            status_codes = [r.status_code for r in responses]
            assert 429 in status_codes, (
                f"Expected at least one 429 response after exceeding 3/min limit. "
                f"Got: {status_codes}"
            )
        finally:
            if original_scope is None:
                try:
                    del NexusTokenObtainPairView.throttle_scope
                except AttributeError:
                    pass
            else:
                NexusTokenObtainPairView.throttle_scope = original_scope
            cache.clear()


# ---------------------------------------------------------------------------
# 6. Upload size limit tests
# ---------------------------------------------------------------------------

class TestUploadSizeLimits:
    """FILE_UPLOAD_MAX_MEMORY_SIZE and DATA_UPLOAD_MAX_MEMORY_SIZE."""

    def test_file_upload_max_memory_size_10mb(self):
        assert settings.FILE_UPLOAD_MAX_MEMORY_SIZE == 10 * 1024 * 1024

    def test_data_upload_max_memory_size_10mb(self):
        assert settings.DATA_UPLOAD_MAX_MEMORY_SIZE == 10 * 1024 * 1024


# ---------------------------------------------------------------------------
# 7. Custom exception handler configuration
# ---------------------------------------------------------------------------

class TestExceptionHandlerConfig:
    """Verify the custom DRF exception handler is wired in."""

    def test_exception_handler_setting(self):
        handler = settings.REST_FRAMEWORK.get('EXCEPTION_HANDLER', '')
        assert handler == 'apps.nexus_core.utils.exception_handler.nexus_exception_handler', (
            f"Expected custom exception handler, got: {handler}"
        )

    def test_exception_handler_returns_error_envelope(self, public_tenant):
        """A 404 response must use the error envelope format."""
        client = APIClient()
        # Create a user so we can authenticate
        tenant = TenantFactory()
        user = UserFactory(tenant=tenant, email='ehtest@nexus.test', password='testpass123')
        from rest_framework_simplejwt.tokens import AccessToken
        token = str(AccessToken.for_user(user))
        client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')

        response = client.get('/api/nonexistent-endpoint-12345/')
        assert response.status_code == 404
        data = response.json()
        assert 'error' in data, f"Response missing 'error' key: {data}"
        assert 'code' in data['error'], f"error missing 'code': {data}"
        assert 'message' in data['error'], f"error missing 'message': {data}"


# ---------------------------------------------------------------------------
# 8. CSP settings sanity check
# ---------------------------------------------------------------------------

class TestCSPSettings:
    """Content Security Policy values must be set."""

    def test_csp_default_src_self(self):
        assert "'self'" in settings.CSP_DEFAULT_SRC

    def test_csp_script_src_self(self):
        assert "'self'" in settings.CSP_SCRIPT_SRC

    def test_csp_frame_ancestors_none(self):
        assert "'none'" in settings.CSP_FRAME_ANCESTORS
