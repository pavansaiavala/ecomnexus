"""
Idempotency middleware for Nexus OMS.

Closes: ORDER-SEC-007 (replay attack via duplicate orders), CHAOS-060-063

For POST/PUT/PATCH requests carrying an `Idempotency-Key` header on
protected endpoints:

1. Look up `idempotency:{tenant_id}:{key}` in Redis.
2. If found  → return the cached response unchanged (idempotent replay).
3. If not found but a *different* payload was sent with the same key → 409.
4. If not found → execute request normally, cache response for 24 h, return.

Scope: POST /orders/, POST /payments/, POST /returns/
       plus any endpoint whose path is listed in IDEMPOTENT_PATHS.
"""

import hashlib
import json
import logging

from django.core.cache import cache
from django.http import JsonResponse

logger = logging.getLogger(__name__)

# 24 hours in seconds
IDEMPOTENCY_TTL = 60 * 60 * 24

# Paths that MUST honour the Idempotency-Key header.
# Checked via str.startswith, so trailing slashes are fine.
IDEMPOTENT_PATHS = (
    '/api/orders/',
    '/api/payments/',
    '/api/returns/',
    '/api/webhooks/',
)

IDEMPOTENT_METHODS = {'POST', 'PUT', 'PATCH'}


def _is_idempotent_endpoint(path: str) -> bool:
    for prefix in IDEMPOTENT_PATHS:
        if path.startswith(prefix):
            return True
    return False


def _payload_hash(request) -> str:
    """Return a stable SHA-256 of the raw request body."""
    body = getattr(request, 'body', b'') or b''
    return hashlib.sha256(body).hexdigest()


class IdempotencyMiddleware:
    """
    Django WSGI middleware that enforces idempotency for mutating HTTP requests.

    Must be placed AFTER NexusTenantMiddleware in MIDDLEWARE so that
    request.nexus_tenant is available.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        idempotency_key = request.META.get('HTTP_IDEMPOTENCY_KEY', '').strip()

        if (
            request.method in IDEMPOTENT_METHODS
            and idempotency_key
            and _is_idempotent_endpoint(request.path)
        ):
            return self._handle_idempotent(request, idempotency_key)

        return self.get_response(request)

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    def _tenant_id(self, request) -> str:
        tenant = getattr(request, 'nexus_tenant', None)
        if tenant:
            return str(tenant.id)
        # Fallback: use host header so public/anonymous endpoints still work
        return request.META.get('HTTP_HOST', 'unknown')

    def _cache_key(self, tenant_id: str, key: str) -> str:
        return f'idempotency:{tenant_id}:{key}'

    def _handle_idempotent(self, request, idempotency_key: str):
        tenant_id = self._tenant_id(request)
        cache_key = self._cache_key(tenant_id, idempotency_key)
        payload_hash = _payload_hash(request)

        cached = cache.get(cache_key)

        if cached is not None:
            # Key exists — check for payload mismatch (key reuse)
            if cached.get('payload_hash') != payload_hash:
                logger.warning(
                    'Idempotency key reuse with different payload: key=%s tenant=%s',
                    idempotency_key, tenant_id,
                )
                return JsonResponse(
                    {
                        'error': {
                            'code': 'IDEMPOTENCY_KEY_REUSE',
                            'message': (
                                'Idempotency-Key has already been used with a different '
                                'request payload. Use a new key for a new request.'
                            ),
                        }
                    },
                    status=409,
                )

            # Same key, same payload → return the cached response
            logger.debug(
                'Idempotency cache hit: key=%s tenant=%s status=%s',
                idempotency_key, tenant_id, cached['status_code'],
            )
            response = JsonResponse(
                cached['body'],
                status=cached['status_code'],
                safe=False,
            )
            response['X-Idempotency-Replayed'] = 'true'
            return response

        # Cache miss — execute the real request
        response = self.get_response(request)

        # Only cache successful/client-error responses (not 5xx)
        if response.status_code < 500:
            try:
                body = json.loads(response.content)
            except (ValueError, AttributeError):
                body = {}

            cache.set(
                cache_key,
                {
                    'status_code': response.status_code,
                    'body': body,
                    'payload_hash': payload_hash,
                },
                IDEMPOTENCY_TTL,
            )

        return response
