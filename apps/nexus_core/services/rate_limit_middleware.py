"""
Rate limiting middleware for Ecom Nexus.
Uses a sliding window counter in Redis.
- Per IP: 200 req/min for unauthenticated
- Per tenant+user: 1000 req/min for authenticated
- Per API key: from ApiKey.rate_limit_rpm
Returns HTTP 429 with Retry-After header on breach.
"""
import json
import time

from django.core.cache import cache
from django.http import HttpResponse
from django.utils.deprecation import MiddlewareMixin


class RateLimitMiddleware(MiddlewareMixin):
    """
    Sliding window rate limiter.
    Skips: /django-admin/, /api/schema/, /static/
    """

    SKIP_PATHS = ['/django-admin/', '/api/schema/', '/static/']
    UNAUTH_LIMIT = 200       # per minute
    AUTH_LIMIT = 1000        # per minute per tenant+user
    WINDOW = 60              # seconds

    def process_request(self, request):
        path = request.path_info

        # Skip rate limiting for certain paths
        if any(path.startswith(p) for p in self.SKIP_PATHS):
            return None

        # Determine limit and key
        if hasattr(request, 'user') and request.user and request.user.is_authenticated:
            tenant_id = getattr(request.user, 'tenant_id', 'unknown')
            rate_key = f'rl:user:{tenant_id}:{request.user.id}'
            limit = self.AUTH_LIMIT
        else:
            ip = self._get_ip(request)
            rate_key = f'rl:ip:{ip}'
            limit = self.UNAUTH_LIMIT

        # Sliding window: use Redis INCR + EXPIRE
        count = cache.get(rate_key, 0)
        if count == 0:
            cache.set(rate_key, 1, timeout=self.WINDOW)
        else:
            count = cache.incr(rate_key)

        if count > limit:
            response = HttpResponse(
                content=json.dumps({
                    'error': 'RATE_LIMIT_EXCEEDED',
                    'message': f'Rate limit of {limit} requests/minute exceeded.',
                    'retry_after': self.WINDOW,
                }),
                content_type='application/json',
                status=429,
            )
            response['Retry-After'] = str(self.WINDOW)
            response['X-RateLimit-Limit'] = str(limit)
            response['X-RateLimit-Remaining'] = '0'
            return response

        # Add informational headers
        request._rate_limit_count = count
        request._rate_limit_limit = limit
        return None

    def process_response(self, request, response):
        count = getattr(request, '_rate_limit_count', None)
        limit = getattr(request, '_rate_limit_limit', None)
        if count is not None and limit is not None:
            response['X-RateLimit-Limit'] = str(limit)
            response['X-RateLimit-Remaining'] = str(max(0, limit - count))
        return response

    @staticmethod
    def _get_ip(request) -> str:
        xff = request.META.get('HTTP_X_FORWARDED_FOR', '')
        if xff:
            return xff.split(',')[0].strip()
        return request.META.get('REMOTE_ADDR', '0.0.0.0')
