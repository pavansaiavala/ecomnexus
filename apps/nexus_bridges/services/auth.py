"""
Bridge authentication: verifies inbound HTTP requests from a storefront
bridge and produces signed headers for outbound webhooks.

Verification contract (inbound → Nexus):
  Authorization: Bearer <access_token>
  X-Nexus-Bridge-Installation: <installation_id>
  X-Nexus-Bridge-Signature: sha256=<hex_hmac>
  X-Nexus-Bridge-Timestamp: <unix_seconds>

Signing contract (outbound Nexus → bridge):
  X-Nexus-Signature: sha256=<hex_hmac>
  X-Nexus-Timestamp: <unix_seconds>
  X-Nexus-Event: <event_type>

HMAC body is `b"{timestamp}.{raw_body}"` so replayed captures older than
REPLAY_WINDOW_SECONDS are rejected.

Relies on Fernet encryption from apps.nexus_channels.services.credentials
for reading/writing the stored secrets.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import logging
import secrets
import time
from dataclasses import dataclass
from typing import Optional

from apps.nexus_channels.services.credentials import (
    decrypt_credentials,
    encrypt_credentials,
)

logger = logging.getLogger('nexus.bridges.auth')

# Anti-replay window — bridge clocks can skew a minute; five is generous
# but still prevents week-old replays.
REPLAY_WINDOW_SECONDS = 5 * 60

# Header names — keep these as module constants so tests can reference them
HDR_INSTALLATION = 'X-Nexus-Bridge-Installation'
HDR_SIGNATURE = 'X-Nexus-Bridge-Signature'
HDR_TIMESTAMP = 'X-Nexus-Bridge-Timestamp'

OUT_HDR_SIGNATURE = 'X-Nexus-Signature'
OUT_HDR_TIMESTAMP = 'X-Nexus-Timestamp'
OUT_HDR_EVENT = 'X-Nexus-Event'


# ────────────────────────────────────────────────────────────────
#  Data objects
# ────────────────────────────────────────────────────────────────


@dataclass
class AuthResult:
    ok: bool
    installation: Optional[object] = None
    error: str = ''


# ────────────────────────────────────────────────────────────────
#  Secret helpers
# ────────────────────────────────────────────────────────────────


def _decrypt_secret_field(field_value) -> str:
    """Return the plaintext secret stored in an encrypted JSON field."""
    if not field_value:
        return ''
    plain = decrypt_credentials(field_value)
    if isinstance(plain, dict):
        return str(plain.get('value', '') or '')
    if isinstance(plain, str):
        return plain
    return ''


def _encrypt_secret(value: str) -> dict:
    """Wrap a plaintext secret as an encrypted JSON blob for persistence."""
    return encrypt_credentials({'value': value})


def generate_secret(nbytes: int = 32) -> str:
    """Cryptographically random URL-safe token."""
    return secrets.token_urlsafe(nbytes)


def generate_public_key(nbytes: int = 24) -> str:
    """Publishable key used by in-browser trackers."""
    return 'pk_' + secrets.token_urlsafe(nbytes)


# ────────────────────────────────────────────────────────────────
#  Core authenticator
# ────────────────────────────────────────────────────────────────


class BridgeAuthenticator:
    """
    Verifies inbound bridge HTTP requests and produces outbound headers.

    All comparisons use hmac.compare_digest for constant-time safety
    (SEC — prevents timing oracle).
    """

    @staticmethod
    def _expected_signature(body: bytes, timestamp: str, secret: str) -> str:
        msg = timestamp.encode('utf-8') + b'.' + (body or b'')
        digest = hmac.new(
            secret.encode('utf-8'), msg, hashlib.sha256,
        ).hexdigest()
        return f'sha256={digest}'

    @classmethod
    def verify_request(cls, request) -> AuthResult:
        """
        Verify an inbound DRF/Django request.

        Contract:
          - Pulls installation_id from X-Nexus-Bridge-Installation header
          - Compares access_token against Authorization: Bearer ...
          - Recomputes HMAC of `{timestamp}.{body}` with bridge_secret
          - Enforces a REPLAY_WINDOW_SECONDS timestamp window

        On success attaches `request.bridge_installation` for downstream
        views — we avoid DRF-level auth classes because the
        installation_id isn't a user.
        """
        from apps.nexus_bridges.models import BridgeInstallation

        installation_id = request.headers.get(HDR_INSTALLATION, '').strip()
        signature = request.headers.get(HDR_SIGNATURE, '').strip()
        timestamp = request.headers.get(HDR_TIMESTAMP, '').strip()
        auth_header = request.headers.get('Authorization', '').strip()

        if not (installation_id and signature and timestamp and auth_header):
            return AuthResult(False, error='Missing bridge auth headers')

        # Replay window check
        try:
            ts_val = int(timestamp)
        except (TypeError, ValueError):
            return AuthResult(False, error='Malformed timestamp')
        skew = abs(int(time.time()) - ts_val)
        if skew > REPLAY_WINDOW_SECONDS:
            return AuthResult(False, error=f'Timestamp skew {skew}s exceeds window')

        # Token extraction
        if not auth_header.lower().startswith('bearer '):
            return AuthResult(False, error='Authorization must be Bearer')
        raw_token = auth_header.split(' ', 1)[1].strip()

        # Lookup installation
        try:
            installation = BridgeInstallation.objects.filter(
                id=installation_id, status='ACTIVE', is_deleted=False,
            ).first()
        except Exception as exc:  # e.g. malformed UUID
            logger.warning('Bridge lookup failed: %s', exc)
            return AuthResult(False, error='Invalid installation_id')
        if installation is None:
            return AuthResult(False, error='Unknown or inactive installation')

        # Constant-time compare the access_token
        stored_token = _decrypt_secret_field(installation.access_token)
        if not stored_token or not hmac.compare_digest(stored_token, raw_token):
            return AuthResult(False, error='Access token mismatch')

        # Recompute HMAC and compare
        bridge_secret = _decrypt_secret_field(installation.bridge_secret)
        if not bridge_secret:
            return AuthResult(False, error='Bridge secret missing')

        body = request.body if hasattr(request, 'body') else b''
        expected = cls._expected_signature(body, timestamp, bridge_secret)
        if not hmac.compare_digest(expected, signature):
            return AuthResult(False, error='Signature mismatch')

        # Good. Attach context for downstream views.
        request.bridge_installation = installation
        request.nexus_tenant = installation.tenant
        return AuthResult(True, installation=installation)

    # ── Platform-specific inbound webhook verification ────────────
    # These verify webhooks pushed *by* the platform (Shopify / WooCommerce)
    # to Nexus.  They are separate from verify_request() which verifies
    # calls coming from the Nexus bridge plugin itself.

    @staticmethod
    def verify_shopify_hmac(secret: str, body: bytes, provided_hmac: str) -> bool:
        """
        Verify an inbound Shopify webhook.

        secret        : SHOPIFY_WEBHOOK_SECRET (plaintext str from settings or
                        the installation's webhook_secret field)
        body          : request.body  — raw bytes, NOT decoded JSON
        provided_hmac : value of the X-Shopify-Hmac-SHA256 header
                        (Django META key: HTTP_X_SHOPIFY_HMAC_SHA256)
        """
        if not (secret and body is not None and provided_hmac):
            return False
        computed = base64.b64encode(
            hmac.new(
                secret.encode('utf-8'),
                body,
                digestmod=hashlib.sha256,
            ).digest()
        ).decode('utf-8')
        return hmac.compare_digest(computed, provided_hmac)

    @staticmethod
    def verify_woocommerce_hmac(secret: str, body: bytes, provided_sig: str) -> bool:
        """
        Verify an inbound WooCommerce webhook.

        secret       : WOOCOMMERCE_WEBHOOK_SECRET (plaintext str from settings
                       or the installation's webhook_secret field)
        body         : request.body  — raw bytes, NOT decoded JSON
        provided_sig : value of the X-WC-Webhook-Signature header
                       (Django META key: HTTP_X_WC_WEBHOOK_SIGNATURE)
        """
        if not (secret and body is not None and provided_sig):
            return False
        computed = base64.b64encode(
            hmac.new(
                secret.encode('utf-8'),
                body,
                digestmod=hashlib.sha256,
            ).digest()
        ).decode('utf-8')
        return hmac.compare_digest(computed, provided_sig)

    @classmethod
    def verify_platform_webhook(cls, request, installation) -> AuthResult:
        """
        Dispatch to the correct platform HMAC verifier based on the
        installation's platform field.

        Handles:
          SHOPIFY     — X-Shopify-Hmac-SHA256   (base64 HMAC-SHA256)
          WOOCOMMERCE — X-WC-Webhook-Signature  (base64 HMAC-SHA256)

        Returns an AuthResult just like verify_request(), so callers can
        use a consistent interface.
        """
        platform = (getattr(installation, 'platform', '') or '').upper()
        body = request.body if hasattr(request, 'body') else b''
        secret = _decrypt_secret_field(installation.webhook_secret)

        if not secret:
            return AuthResult(False, error='webhook_secret not configured for installation')

        if platform == 'SHOPIFY':
            # Django converts X-Shopify-Hmac-SHA256 → HTTP_X_SHOPIFY_HMAC_SHA256
            provided = request.META.get('HTTP_X_SHOPIFY_HMAC_SHA256', '').strip()
            if not provided:
                return AuthResult(False, error='Missing X-Shopify-Hmac-SHA256 header')
            if not cls.verify_shopify_hmac(secret, body, provided):
                return AuthResult(False, error='Shopify HMAC mismatch')

        elif platform == 'WOOCOMMERCE':
            # Django converts X-WC-Webhook-Signature → HTTP_X_WC_WEBHOOK_SIGNATURE
            provided = request.META.get('HTTP_X_WC_WEBHOOK_SIGNATURE', '').strip()
            if not provided:
                return AuthResult(False, error='Missing X-WC-Webhook-Signature header')
            if not cls.verify_woocommerce_hmac(secret, body, provided):
                return AuthResult(False, error='WooCommerce HMAC mismatch')

        else:
            return AuthResult(
                False,
                error=f'Platform {platform!r} does not support direct webhook HMAC verification',
            )

        request.bridge_installation = installation
        request.nexus_tenant = installation.tenant
        return AuthResult(True, installation=installation)

    @classmethod
    def sign_webhook_payload(cls, installation, payload_bytes: bytes,
                             event_type: str = '') -> dict:
        """
        Produce a dict of headers to attach to an outbound HTTP request.
        `payload_bytes` must be the exact body we're about to send —
        the bridge verifies the signature against that byte stream.
        """
        secret = _decrypt_secret_field(installation.webhook_secret)
        if not secret:
            raise RuntimeError('Installation has no webhook_secret configured')
        timestamp = str(int(time.time()))
        msg = timestamp.encode('utf-8') + b'.' + (payload_bytes or b'')
        digest = hmac.new(
            secret.encode('utf-8'), msg, hashlib.sha256,
        ).hexdigest()
        headers = {
            OUT_HDR_SIGNATURE: f'sha256={digest}',
            OUT_HDR_TIMESTAMP: timestamp,
            'Content-Type': 'application/json',
        }
        if event_type:
            headers[OUT_HDR_EVENT] = event_type
        return headers


def sign_webhook_payload(installation, payload_bytes: bytes,
                         event_type: str = '') -> dict:
    """Module-level shortcut matching the spec call site."""
    return BridgeAuthenticator.sign_webhook_payload(
        installation, payload_bytes, event_type=event_type,
    )
