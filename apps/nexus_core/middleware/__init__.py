"""
nexus_core.middleware package

This package exposes all Nexus middleware classes.  Python resolves package
imports before sibling .py files, so this __init__ fully replaces the old
middleware.py module.  All classes that were previously in middleware.py are
re-implemented here so nothing breaks.
"""

import logging
import urllib.parse

from django.core.cache import cache
from django.http import HttpResponse
from django.utils.deprecation import MiddlewareMixin

from apps.nexus_core.managers import clear_current_tenant, get_current_tenant, set_current_tenant

logger = logging.getLogger(__name__)

# Patterns that indicate XSS injection attempts in query strings
XSS_QUERY_PATTERNS = ('<script', 'javascript:', 'onerror=', 'onload=', 'onmouseover=')

TENANT_CACHE_TTL = 300  # 5 minutes


class XSSQueryStringMiddleware:
    """
    Rejects requests whose query strings contain known XSS injection patterns.
    Logs each rejection as a SecurityAlert (SEC-003).
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        raw_query = request.META.get('QUERY_STRING', '')
        decoded_query = urllib.parse.unquote_plus(raw_query).lower()

        for pattern in XSS_QUERY_PATTERNS:
            if pattern in decoded_query:
                self._log_security_alert(request, raw_query, pattern)
                return HttpResponse(
                    '{"error": {"code": "INVALID_REQUEST", "message": "Suspicious query string rejected."}}',
                    content_type='application/json',
                    status=400,
                )

        return self.get_response(request)

    @staticmethod
    def _log_security_alert(request, raw_query: str, matched_pattern: str):
        logger.warning(
            "XSS query string blocked | pattern=%s | path=%s | ip=%s | query=%s",
            matched_pattern,
            request.path,
            XSSQueryStringMiddleware._get_ip(request),
            raw_query[:500],
        )
        try:
            from apps.nexus_core.models import SecurityAlert
            tenant = getattr(request, 'nexus_tenant', None)
            user = getattr(request, 'user', None)
            if user and not user.is_authenticated:
                user = None
            SecurityAlert.objects.create(
                tenant=tenant,
                alert_type='UNKNOWN',
                severity='HIGH',
                source_ip=XSSQueryStringMiddleware._get_ip(request),
                user=user,
                details={
                    'path': request.path,
                    'matched_pattern': matched_pattern,
                    'raw_query': raw_query[:500],
                    'description': 'XSS pattern in query string',
                },
            )
        except Exception:
            logger.exception("Failed to create SecurityAlert for XSS query block")

    @staticmethod
    def _get_ip(request) -> str:
        x_forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
        if x_forwarded:
            return x_forwarded.split(',')[0].strip()
        return request.META.get('REMOTE_ADDR', '')


class NexusTenantMiddleware(MiddlewareMixin):
    """
    Runs after TenantMainMiddleware. Extracts tenant from JWT claims,
    validates, caches the Tenant object, and sets it in threading.local().
    Falls back to request.tenant (set by django-tenants) when JWT has no tenant_id.
    """

    def process_request(self, request):
        request.nexus_tenant = None

        # Fallback 1: use tenant already resolved by django-tenants middleware
        tenant = getattr(request, 'tenant', None)

        # Fallback 2: extract tenant_id from JWT — accept either Authorization
        # header (API/mobile clients) or the nexus_access httpOnly cookie
        # (browser clients using cookie auth).
        token_str = None
        auth_header = request.META.get('HTTP_AUTHORIZATION', '')
        if auth_header.startswith('Bearer '):
            token_str = auth_header.split(' ', 1)[1]
        else:
            token_str = request.COOKIES.get('nexus_access')

        if token_str:
            try:
                from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
                from rest_framework_simplejwt.tokens import UntypedToken

                try:
                    validated = UntypedToken(token_str)
                except (InvalidToken, TokenError):
                    pass
                else:
                    tenant_id = validated.payload.get('tenant_id')
                    if tenant_id:
                        cache_key = f'tenant:{tenant_id}'
                        tenant = cache.get(cache_key)
                        if tenant is None:
                            from apps.nexus_core.models import Tenant
                            try:
                                tenant = Tenant.objects.get(id=tenant_id, is_active=True)
                                cache.set(cache_key, tenant, TENANT_CACHE_TTL)
                            except Tenant.DoesNotExist:
                                logger.warning("Tenant %s not found or inactive", tenant_id)
            except Exception:
                logger.exception("Error in NexusTenantMiddleware")

        if tenant is not None:
            request.nexus_tenant = tenant
            set_current_tenant(tenant)

        return None

    def process_response(self, request, response):
        clear_current_tenant()
        return response


class ApiUsageLoggingMiddleware:
    """
    Logs API key requests to ApiUsageLog.
    Runs after the view — uses process_response.
    Only logs when request.api_key is set (i.e., API key auth was used).
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        import time
        start = time.time()
        response = self.get_response(request)
        elapsed_ms = int((time.time() - start) * 1000)

        api_key = getattr(request, 'api_key', None)
        if api_key:
            try:
                from apps.nexus_core.models import ApiUsageLog
                tenant = getattr(request, 'nexus_tenant', None) or api_key.tenant
                ApiUsageLog.objects.create(
                    tenant=tenant,
                    api_key=api_key,
                    endpoint=request.path[:255],
                    method=request.method,
                    status_code=response.status_code,
                    response_ms=elapsed_ms,
                    ip_address=self._get_ip(request),
                )
            except Exception:
                pass  # Never fail on logging

        return response

    @staticmethod
    def _get_ip(request) -> str:
        x_forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
        if x_forwarded:
            return x_forwarded.split(',')[0].strip()
        return request.META.get('REMOTE_ADDR', '')


# Lazy import to avoid circular — IdempotencyMiddleware is in its own sub-module
from apps.nexus_core.middleware.idempotency import IdempotencyMiddleware  # noqa: E402

__all__ = [
    'NexusTenantMiddleware',
    'ApiUsageLoggingMiddleware',
    'XSSQueryStringMiddleware',
    'IdempotencyMiddleware',
    'get_current_tenant',
    'set_current_tenant',
    'clear_current_tenant',
]
