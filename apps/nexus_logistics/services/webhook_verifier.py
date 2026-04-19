"""
Carrier webhook signature verification.

Every inbound carrier webhook must be HMAC-SHA256 signed with the tenant's
per-carrier shared secret. Unsigned or invalid webhooks are rejected.

Secret source (in priority order):
  1. Carrier model `webhook_secret` column (if model has it)
  2. TenantSettings key `carrier:{code}:webhook_secret`
  3. Global setting `NEXUS_CARRIER_WEBHOOK_SECRETS[{code}]`

Signature header per carrier (common pattern):
  - Shiprocket:     X-Shiprocket-Signature
  - Delhivery:      X-Delhivery-Signature
  - Bluedart:       X-Bluedart-Signature
  - DTDC:           X-DTDC-Signature
  - Ekart:          X-Ekart-Signature
  - XpressBees:     X-Xpressbees-Signature
  - Shadowfax:      X-Shadowfax-Signature
  - Generic:        X-Webhook-Signature

If a carrier uses a non-HMAC scheme (e.g., static API token), wire its adapter's
`verify_webhook()` method instead.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
from typing import Optional

logger = logging.getLogger(__name__)


SIGNATURE_HEADERS = {
    'SHIPROCKET': 'X-Shiprocket-Signature',
    'DELHIVERY': 'X-Delhivery-Signature',
    'BLUEDART': 'X-Bluedart-Signature',
    'DTDC': 'X-DTDC-Signature',
    'EKART': 'X-Ekart-Signature',
    'XPRESSBEES': 'X-Xpressbees-Signature',
    'SHADOWFAX': 'X-Shadowfax-Signature',
}
DEFAULT_HEADER = 'X-Webhook-Signature'


class WebhookVerificationError(Exception):
    pass


def _get_secret(carrier_code: str, tenant) -> Optional[str]:
    code = carrier_code.upper()

    # Tier 1 — Carrier model `webhook_secret` column (if Carrier exists)
    try:
        from apps.nexus_logistics.models import Carrier
        c = Carrier.objects.filter(code=code, tenant=tenant).first()
        if c and getattr(c, 'webhook_secret', None):
            return c.webhook_secret
    except Exception:
        pass

    # Tier 2 — TenantSettings
    try:
        from apps.nexus_core.models import TenantSettings
        secret = TenantSettings.get(tenant, f'carrier:{code}:webhook_secret', '')
        if secret:
            return secret
    except Exception:
        pass

    # Tier 3 — global setting (use for dev/testing)
    try:
        from django.conf import settings
        mapping = getattr(settings, 'NEXUS_CARRIER_WEBHOOK_SECRETS', {}) or {}
        return mapping.get(code)
    except Exception:
        return None


def _constant_time_compare(a: str, b: str) -> bool:
    return hmac.compare_digest(
        (a or '').encode('utf-8'),
        (b or '').encode('utf-8'),
    )


def verify_carrier_webhook(
    carrier_code: str,
    tenant,
    headers: dict,
    raw_body: bytes,
) -> bool:
    """
    Returns True iff signature header is present and matches HMAC-SHA256 of
    `raw_body` with the tenant's per-carrier secret.

    Raises WebhookVerificationError with a precise reason.
    """
    code = (carrier_code or '').upper()
    secret = _get_secret(code, tenant)
    if not secret:
        raise WebhookVerificationError(
            f'No webhook_secret configured for carrier={code} tenant={tenant.pk}'
        )

    header_name = SIGNATURE_HEADERS.get(code, DEFAULT_HEADER)
    # Django/DRF normalizes headers to 'HTTP_X_...' format; the `request.headers`
    # dict normalizes this back, but also check raw meta for safety.
    sig = (
        headers.get(header_name)
        or headers.get(DEFAULT_HEADER)
        or headers.get('X-Signature')
        or ''
    )
    if not sig:
        raise WebhookVerificationError(f'Missing signature header ({header_name})')

    # Strip optional scheme prefix like "sha256=..."
    if '=' in sig and sig.lower().startswith('sha256='):
        sig = sig.split('=', 1)[1]

    expected = hmac.new(
        secret.encode('utf-8'),
        raw_body or b'',
        hashlib.sha256,
    ).hexdigest()

    if not _constant_time_compare(sig, expected):
        raise WebhookVerificationError('Signature mismatch')

    return True
