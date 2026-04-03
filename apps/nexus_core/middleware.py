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
__all__ = ['NexusTenantMiddleware', 'get_current_tenant', 'set_current_tenant']
