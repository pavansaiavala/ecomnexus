import logging

from django.core.cache import cache
from django.utils.deprecation import MiddlewareMixin

from .managers import clear_current_tenant, get_current_tenant, set_current_tenant

logger = logging.getLogger(__name__)

TENANT_CACHE_TTL = 300  # 5 minutes


class NexusTenantMiddleware(MiddlewareMixin):
    """
    Runs after TenantMainMiddleware. Extracts tenant from JWT claims,
    validates, caches the Tenant object, and sets it in threading.local().
    """

    def process_request(self, request):
        request.nexus_tenant = None

        auth_header = request.META.get('HTTP_AUTHORIZATION', '')
        if not auth_header.startswith('Bearer '):
            return None

        token_str = auth_header.split(' ', 1)[1]

        try:
            from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
            from rest_framework_simplejwt.tokens import UntypedToken

            try:
                validated = UntypedToken(token_str)
            except (InvalidToken, TokenError):
                return None

            tenant_id = validated.payload.get('tenant_id')
            if not tenant_id:
                return None

            cache_key = f'tenant:{tenant_id}'
            tenant = cache.get(cache_key)

            if tenant is None:
                from .models import Tenant
                try:
                    tenant = Tenant.objects.get(id=tenant_id, is_active=True)
                    cache.set(cache_key, tenant, TENANT_CACHE_TTL)
                except Tenant.DoesNotExist:
                    logger.warning("Tenant %s not found or inactive", tenant_id)
                    return None

            request.nexus_tenant = tenant
            set_current_tenant(tenant)

        except Exception:
            logger.exception("Error in NexusTenantMiddleware")

        return None

    def process_response(self, request, response):
        clear_current_tenant()
        return response


# Re-exported from .managers: get_current_tenant, set_current_tenant, clear_current_tenant
class ApiUsageLoggingMiddleware:
    """
    Logs API key requests to ApiUsageLog.
    Runs after the view — uses process_response.
    Only logs when request.api_key is set (i.e., API key auth was used).
    """
    def __init__(self, get_response):
        self.get_response = get_response
        self._start_times = {}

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


# Re-exported from .managers: get_current_tenant, set_current_tenant, clear_current_tenant
__all__ = ['NexusTenantMiddleware', 'ApiUsageLoggingMiddleware', 'get_current_tenant', 'set_current_tenant']
