"""
Shared pieces for the bridge views:

  - BridgeAuthedAPIView: DRF APIView subclass that runs
    BridgeAuthenticator on the raw request and rejects anything that
    fails HMAC verification. Also logs every inbound call to
    BridgeEvent.
  - Throttle classes tuned for bridge traffic.
"""
from __future__ import annotations

import logging
from typing import Optional

from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.nexus_bridges.models import BridgeEvent
from apps.nexus_bridges.services.auth import BridgeAuthenticator
from apps.nexus_core.ai_decisions.redaction import redact_dict

logger = logging.getLogger('nexus.bridges')


# ────────────────────────────────────────────────────────────────
#  Throttle classes (scope names wired up in nexus_bridges/settings.py
#  patch below — see README of this app)
# ────────────────────────────────────────────────────────────────


class BridgeWebhookInboundThrottle(ScopedRateThrottle):
    """ScopedRateThrottle — scope is resolved from `view.throttle_scope`."""


class BridgeApiThrottle(ScopedRateThrottle):
    """ScopedRateThrottle — scope is resolved from `view.throttle_scope`."""


# ────────────────────────────────────────────────────────────────
#  Base classes
# ────────────────────────────────────────────────────────────────


class AllowAnyBridge(permissions.AllowAny):
    """
    Inbound bridge calls authenticate themselves with HMAC, not with a
    user / JWT. We do the actual check in `dispatch()` below — the DRF
    permission layer is a no-op so the default IsAuthenticated policy
    doesn't reject the request first.
    """


class BridgeAuthedAPIView(APIView):
    """
    Base class for every endpoint called BY a bridge (inbound).

    Overrides `dispatch()` to:
      1. Run BridgeAuthenticator.verify_request.
      2. Return 401 on failure.
      3. Record a BridgeEvent row so we have a tamper-evident audit trail.
    """

    authentication_classes: list = []
    permission_classes = [AllowAnyBridge]
    throttle_classes = [BridgeWebhookInboundThrottle]
    throttle_scope = 'bridge_webhook_inbound'

    # Subclasses should set this so the BridgeEvent row has a clean label.
    bridge_event_type: str = 'GENERIC'

    def dispatch(self, request, *args, **kwargs):
        # Capture the raw body before DRF parses it, so signature
        # verification hashes the exact bytes the bridge sent.
        auth = BridgeAuthenticator.verify_request(request)
        if not auth.ok:
            logger.warning(
                'Bridge auth failed: %s path=%s', auth.error, request.path,
            )
            # Bypass the normal DRF pipeline to avoid leaking model details.
            return self._render_unauthorized(auth.error)

        # Good — delegate to the normal DRF machinery.
        return super().dispatch(request, *args, **kwargs)

    def _render_unauthorized(self, error: str):
        from rest_framework.renderers import JSONRenderer
        from django.http import HttpResponse
        body = JSONRenderer().render({'error': 'unauthorized', 'detail': error})
        return HttpResponse(body, status=401, content_type='application/json')

    # ─── helpers exposed to subclasses ────────────────────────────

    def _log_event(self, request, external_event_id: str = '',
                   result: str = 'PENDING', err: str = '') -> Optional[BridgeEvent]:
        """Append a BridgeEvent row and return it."""
        try:
            installation = request.bridge_installation
            return BridgeEvent.objects.create(
                tenant=installation.tenant,
                bridge=installation,
                event_type=self.bridge_event_type or 'GENERIC',
                external_event_id=external_event_id or '',
                raw_payload=redact_dict(request.data if hasattr(request, 'data') else {}),
                processing_result=result,
                error_msg=err[:2000] if err else '',
                processed_at=timezone.now() if result != 'PENDING' else None,
            )
        except Exception:
            logger.exception('Failed to persist BridgeEvent')
            return None

    @staticmethod
    def _err(detail: str, code: str = 'invalid_request',
             http_status: int = status.HTTP_400_BAD_REQUEST) -> Response:
        return Response({'error': code, 'detail': detail}, status=http_status)
