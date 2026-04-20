"""
RequestContextMiddleware — stamps each request with a request_id and
populates the logging contextvars so structured logs carry request_id,
tenant_id, user_id, path, method automatically.
"""
from __future__ import annotations

import uuid

from apps.nexus_core.observability.context import (
    reset_log_context, set_log_context,
)


class RequestContextMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        req_id = (
            request.headers.get('X-Request-ID')
            or request.META.get('HTTP_X_REQUEST_ID')
            or f'req_{uuid.uuid4().hex[:16]}'
        )
        tenant_id = ''
        try:
            tenant = getattr(request, 'nexus_tenant', None) or getattr(request, 'tenant', None)
            if tenant is not None:
                tenant_id = str(getattr(tenant, 'pk', '') or '')
        except Exception:
            pass
        user_id = ''
        try:
            user = getattr(request, 'user', None)
            if user is not None and getattr(user, 'is_authenticated', False):
                user_id = str(getattr(user, 'pk', '') or '')
        except Exception:
            pass

        set_log_context(
            request_id=req_id,
            tenant_id=tenant_id,
            user_id=user_id,
            path=(request.path or '')[:120],
            method=request.method,
        )
        try:
            response = self.get_response(request)
            response['X-Request-ID'] = req_id
            return response
        finally:
            reset_log_context()
