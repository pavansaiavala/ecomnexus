"""
/api/metrics/ Prometheus endpoint.

Not authenticated — but IP-gated. Only accepts from localhost or the
tenant-configured scrape CIDRs (settings.NEXUS_METRICS_ALLOWED_CIDRS).
"""
from __future__ import annotations

import ipaddress

from django.http import HttpResponse, HttpResponseForbidden
from rest_framework.permissions import AllowAny
from rest_framework.views import APIView

from .metrics import metrics


DEFAULT_ALLOWED_CIDRS = (
    '127.0.0.0/8',
    '10.0.0.0/8',
    '172.16.0.0/12',
    '192.168.0.0/16',
    '::1/128',
)


def _client_ip(request) -> str:
    xff = request.META.get('HTTP_X_FORWARDED_FOR')
    if xff:
        return xff.split(',')[0].strip()
    return request.META.get('REMOTE_ADDR', '') or '127.0.0.1'


def _is_allowed(ip: str, allowed) -> bool:
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    for cidr in allowed:
        try:
            if addr in ipaddress.ip_network(cidr, strict=False):
                return True
        except ValueError:
            continue
    return False


class MetricsView(APIView):
    """GET /api/metrics/ — Prometheus scrape endpoint."""
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        from django.conf import settings
        allowed = tuple(
            getattr(settings, 'NEXUS_METRICS_ALLOWED_CIDRS', DEFAULT_ALLOWED_CIDRS)
        )
        ip = _client_ip(request)
        if not _is_allowed(ip, allowed):
            return HttpResponseForbidden('metrics scrape not allowed from this IP')
        body, content_type = metrics.render()
        return HttpResponse(body, content_type=content_type)
