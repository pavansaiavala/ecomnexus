"""Lightweight health-check and readiness endpoints."""
import time
from django.db import connection
from django.core.cache import cache
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response


@api_view(['GET'])
@permission_classes([AllowAny])
def health(request):
    return Response({'status': 'ok', 'ts': int(time.time())})


@api_view(['GET'])
@permission_classes([AllowAny])
def readiness(request):
    checks = {}
    # DB check
    try:
        connection.ensure_connection()
        checks['db'] = 'ok'
    except Exception as e:
        checks['db'] = f'error: {e}'

    # Cache check
    try:
        cache.set('_readiness_probe', 1, 5)
        cache.get('_readiness_probe')
        checks['cache'] = 'ok'
    except Exception as e:
        checks['cache'] = f'error: {e}'

    all_ok = all(v == 'ok' for v in checks.values())
    return Response(
        {'status': 'ok' if all_ok else 'degraded', 'checks': checks},
        status=200 if all_ok else 503,
    )
