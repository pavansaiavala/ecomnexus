"""
Installation lifecycle endpoints:

  - POST /api/v1/bridges/register/    — create a BridgeInstallation and
    issue bridge_secret + webhook_secret + public_tracking_key.
  - POST /api/v1/bridges/heartbeat/   — keep-alive + pending webhook count.
  - POST /api/v1/bridges/uninstall/   — soft-uninstall preserving audit.
  - GET  /api/v1/bridges/me/          — bridge self-lookup.

The register endpoint is the ONE bridge endpoint that is NOT HMAC
authenticated (the bridge doesn't yet have a shared secret to sign
with). It is guarded instead by tenant context — either a JWT user,
an API key, or an X-Nexus-Tenant header paired with a provisioning
token configured by ops.
"""
from __future__ import annotations

import logging
from typing import Optional

from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.nexus_bridges.models import BRIDGE_PLATFORMS, BridgeInstallation
from apps.nexus_bridges.services.auth import (
    _encrypt_secret,
    generate_public_key,
    generate_secret,
)

from ._base import (
    BridgeApiThrottle,
    BridgeAuthedAPIView,
    BridgeWebhookInboundThrottle,
)

logger = logging.getLogger('nexus.bridges.installation')


# ────────────────────────────────────────────────────────────────
#  Register (unauthenticated-by-HMAC — uses normal tenant resolution)
# ────────────────────────────────────────────────────────────────


class BridgeRegisterView(APIView):
    """
    Called by the platform's OAuth callback (Shopify/Webflow) or by
    the plugin install handshake (WooCommerce) once the site operator
    has entered their Nexus API key. The bridge supplies its own
    access_token (it's the token the bridge will use when calling back
    into us); we respond with the pair of shared secrets.
    """

    # No HMAC yet — rely on the global ApiKeyAuthentication / JWT.
    throttle_classes = [BridgeApiThrottle]
    throttle_scope = 'bridge_api'
    permission_classes = [permissions.IsAuthenticated]

    VALID_PLATFORMS = {code for code, _ in BRIDGE_PLATFORMS}

    def post(self, request):
        tenant = getattr(request, 'nexus_tenant', None)
        if tenant is None:
            return Response(
                {'error': 'no_tenant', 'detail': 'Tenant context required'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        data = request.data or {}
        platform = (data.get('platform') or '').upper()
        site_url = data.get('site_url') or ''
        access_token = data.get('access_token') or ''
        scopes = data.get('scopes') or []
        capabilities = data.get('capabilities') or {}

        if platform not in self.VALID_PLATFORMS:
            return Response(
                {'error': 'invalid_platform',
                 'detail': f'platform must be one of {sorted(self.VALID_PLATFORMS)}'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not site_url:
            return Response(
                {'error': 'missing_site_url'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not access_token:
            return Response(
                {'error': 'missing_access_token'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not isinstance(scopes, list):
            return Response({'error': 'scopes_must_be_list'},
                            status=status.HTTP_400_BAD_REQUEST)
        if not isinstance(capabilities, dict):
            return Response({'error': 'capabilities_must_be_object'},
                            status=status.HTTP_400_BAD_REQUEST)

        bridge_secret = generate_secret()
        webhook_secret = generate_secret()
        tracking_key = generate_public_key()

        installation, created = BridgeInstallation.objects.update_or_create(
            tenant=tenant,
            platform=platform,
            site_url=site_url,
            defaults={
                'access_token': _encrypt_secret(access_token),
                'bridge_secret': _encrypt_secret(bridge_secret),
                'webhook_secret': _encrypt_secret(webhook_secret),
                'public_tracking_key': tracking_key,
                'scopes': scopes,
                'capabilities': capabilities,
                'status': 'ACTIVE',
                'uninstalled_at': None,
            },
        )

        dashboard_url = self._build_dashboard_url(tenant, installation)
        return Response(
            {
                'installation_id': str(installation.id),
                'bridge_secret': bridge_secret,
                'webhook_secret': webhook_secret,
                'public_tracking_key': tracking_key,
                'dashboard_url': dashboard_url,
                'created': created,
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    @staticmethod
    def _build_dashboard_url(tenant, installation) -> str:
        # The admin dashboard URL shape is tenant-aware; fall back to a
        # relative path so the caller can compose the final absolute URL.
        return f'/admin/bridges/{installation.platform.lower()}/{installation.id}/'


# ────────────────────────────────────────────────────────────────
#  Heartbeat / Uninstall / Me — require HMAC
# ────────────────────────────────────────────────────────────────


class BridgeHeartbeatView(BridgeAuthedAPIView):
    bridge_event_type = 'HEARTBEAT'
    throttle_classes = [BridgeWebhookInboundThrottle]

    def post(self, request):
        installation = request.bridge_installation
        installation.last_heartbeat_at = timezone.now()
        installation.save(update_fields=['last_heartbeat_at', 'updated_at'])

        # Pending webhook count — pushes that never succeeded are the
        # thing a bridge needs to know about so it can alert the merchant.
        try:
            from apps.nexus_channels.models import ChannelPushLog
            pending = ChannelPushLog.objects.filter(
                tenant=installation.tenant,
                success=False,
            ).count()
        except Exception:
            pending = 0

        return Response({
            'status': installation.status,
            'pending_webhook_count': pending,
            'server_time': timezone.now().isoformat(),
        })


class BridgeUninstallView(BridgeAuthedAPIView):
    bridge_event_type = 'UNINSTALL'

    def post(self, request):
        installation = request.bridge_installation
        installation.status = 'UNINSTALLED'
        installation.uninstalled_at = timezone.now()
        installation.save(update_fields=['status', 'uninstalled_at', 'updated_at'])

        self._log_event(request, result='SUCCESS')
        return Response({'status': 'uninstalled',
                         'uninstalled_at': installation.uninstalled_at.isoformat()})


class BridgeMeView(BridgeAuthedAPIView):
    bridge_event_type = 'ME_LOOKUP'

    def get(self, request):
        inst = request.bridge_installation
        return Response({
            'installation_id': str(inst.id),
            'platform': inst.platform,
            'site_url': inst.site_url,
            'status': inst.status,
            'scopes': inst.scopes,
            'capabilities': inst.capabilities,
            'public_tracking_key': inst.public_tracking_key,
            'last_heartbeat_at':
                inst.last_heartbeat_at.isoformat() if inst.last_heartbeat_at else None,
        })

    # `GET` requests don't carry a body — override dispatch to allow empty
    # body signature. We still require the HMAC headers; BridgeAuthenticator
    # will hash the (empty) body just fine.
    def post(self, request):
        return self.get(request)
