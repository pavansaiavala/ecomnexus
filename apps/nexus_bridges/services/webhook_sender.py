"""
Outbound webhook delivery to storefront bridges.

Flow:
  1. Caller hands us an `installation`, `event_type`, and a JSON-able `payload`.
  2. We resolve the right URL path per platform.
  3. We HMAC-sign via BridgeAuthenticator.sign_webhook_payload.
  4. We POST with exponential backoff (3 attempts).
  5. We persist the outcome into ChannelPushLog so operators can audit
     every outbound push from the standard admin + dashboard.

NOTE on ChannelPushLog: ChannelPushLog.connection is a FK to
ChannelConnection — we lazily create or find a ChannelConnection row per
bridge installation so the existing admin / analytics machinery works
without a second parallel log table.
"""
from __future__ import annotations

import json
import logging
import time
from typing import Optional

from django.utils import timezone

from apps.nexus_channels.models import ChannelConnection, ChannelPushLog
from apps.nexus_core.ai_decisions.redaction import redact_dict

from .auth import BridgeAuthenticator

logger = logging.getLogger('nexus.bridges.webhooks')

# Per-platform URL path for receiving webhooks. Bridges expose this route.
WEBHOOK_PATHS = {
    'WOOCOMMERCE': '/wp-json/nexus-bridge/v1/events',
    'SHOPIFY': '/apps/nexus-bridge/webhooks',
    'WEBFLOW': '/_nexus/webhooks',
}

MAX_ATTEMPTS = 3
BACKOFF_BASE_SECONDS = 0.5  # 0.5, 1.0, 2.0


def _resolve_channel_connection(installation) -> ChannelConnection:
    """
    Find or create the ChannelConnection row mirroring this bridge
    installation so ChannelPushLog keeps a uniform audit trail.
    """
    channel_code_map = {
        'WOOCOMMERCE': 'WOOCOMMERCE',
        'SHOPIFY': 'SHOPIFY',
        'WEBFLOW': 'WEBFLOW',
    }
    code = channel_code_map.get(installation.platform, installation.platform)
    connection_name = f'bridge:{str(installation.id)[:8]}'
    conn, _created = ChannelConnection.objects.get_or_create(
        tenant=installation.tenant,
        channel_code=code,
        connection_name=connection_name,
        defaults={
            'webhook_endpoint_url': installation.site_url,
            'status': 'ACTIVE',
        },
    )
    return conn


def _build_url(installation, event_type: str) -> str:
    base = installation.site_url.rstrip('/')
    path = WEBHOOK_PATHS.get(installation.platform, '/_nexus/webhooks')
    return f'{base}{path}'


def _record_push(connection: ChannelConnection, event_type: str,
                 request_body: dict, status: Optional[int],
                 response_body: dict, ok: bool, attempts: int,
                 err: str = '') -> None:
    """Persist a ChannelPushLog row. Always runs — failures are best-effort."""
    try:
        ChannelPushLog.objects.create(
            tenant=connection.tenant,
            connection=connection,
            push_type='FULFILLMENT' if event_type.startswith('order.')
                      else 'REFUND' if event_type.startswith('refund.')
                      else 'CANCEL' if event_type.endswith('.cancelled')
                      else 'INVENTORY',
            request_payload=redact_dict(request_body),
            response_status=status,
            response_body=response_body or {},
            success=ok,
            attempt_count=attempts,
            error_message=err[:2000],
        )
    except Exception:
        logger.exception('Failed to record ChannelPushLog for %s', event_type)


def send_webhook(installation, event_type: str, payload: dict,
                 timeout: float = 10.0) -> bool:
    """
    Sign + POST to the bridge. Retries up to MAX_ATTEMPTS with exponential
    backoff. Returns True on eventual success.

    We intentionally import `requests` lazily — this module is otherwise
    safe to import during migrations / collectstatic.
    """
    import requests  # local import — avoids hard dependency at module load

    body_dict = {
        'event_type': event_type,
        'payload': payload,
        'installation_id': str(installation.id),
        'sent_at': timezone.now().isoformat(),
    }
    body_bytes = json.dumps(body_dict, default=str).encode('utf-8')

    try:
        headers = BridgeAuthenticator.sign_webhook_payload(
            installation, body_bytes, event_type=event_type,
        )
    except RuntimeError as exc:
        logger.error('Cannot sign webhook — %s', exc)
        return False

    url = _build_url(installation, event_type)
    conn = _resolve_channel_connection(installation)

    last_err = ''
    last_status: Optional[int] = None
    last_body_json: dict = {}

    for attempt in range(1, MAX_ATTEMPTS + 1):
        try:
            resp = requests.post(
                url, data=body_bytes, headers=headers, timeout=timeout,
            )
            last_status = resp.status_code
            try:
                last_body_json = resp.json() if resp.content else {}
            except ValueError:
                last_body_json = {'raw': resp.text[:500]}
            if 200 <= resp.status_code < 300:
                _record_push(conn, event_type, body_dict,
                             last_status, last_body_json,
                             ok=True, attempts=attempt)
                return True
            last_err = f'HTTP {resp.status_code}'
        except Exception as exc:
            last_err = str(exc)

        # Backoff before the next attempt
        if attempt < MAX_ATTEMPTS:
            time.sleep(BACKOFF_BASE_SECONDS * (2 ** (attempt - 1)))

    _record_push(conn, event_type, body_dict,
                 last_status, last_body_json,
                 ok=False, attempts=MAX_ATTEMPTS, err=last_err)
    return False
