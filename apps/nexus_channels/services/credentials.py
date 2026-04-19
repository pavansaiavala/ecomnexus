"""
Credential encryption for ChannelConnection.credentials JSONField.

Prior to this, credentials were labeled "encrypted" but stored as
plaintext JSON. This module provides transparent symmetric encryption
using Fernet (AES-128-CBC + HMAC-SHA256) keyed from Django SECRET_KEY.

Storage format (JSON dict stored in ChannelConnection.credentials):
  {
    "_encrypted": true,
    "_version": 1,
    "payload": "<base64 Fernet token>",
  }

Legacy rows lacking `_encrypted: true` are returned as-is so migration
is transparent and one-way (write encrypts, read decrypts if flagged).

Callers MUST use `encrypt_credentials(d)` before `connection.credentials = ...`
and `decrypt_credentials(connection.credentials)` when reading.

A management command `encrypt_existing_channel_credentials` (provided as a
one-liner in the commit notes) rotates every row to the encrypted shape.
"""
from __future__ import annotations

import base64
import hashlib
import json
import logging
from typing import Any

logger = logging.getLogger(__name__)


_FERNET_CACHE = None


def _get_fernet():
    """Lazy singleton. Derives key from Django SECRET_KEY via SHA-256 → base64."""
    global _FERNET_CACHE
    if _FERNET_CACHE is not None:
        return _FERNET_CACHE
    try:
        from cryptography.fernet import Fernet
        from django.conf import settings
        base = (
            getattr(settings, 'NEXUS_CHANNEL_CREDENTIALS_KEY', '')
            or settings.SECRET_KEY
        )
        if not base:
            raise RuntimeError('No NEXUS_CHANNEL_CREDENTIALS_KEY or SECRET_KEY set')
        digest = hashlib.sha256(base.encode('utf-8')).digest()
        key = base64.urlsafe_b64encode(digest)
        _FERNET_CACHE = Fernet(key)
        return _FERNET_CACHE
    except Exception as exc:
        logger.error('Fernet initialisation failed: %s', exc)
        raise


def encrypt_credentials(plain: Any) -> dict:
    """
    Serialize `plain` as JSON, encrypt, return wrapped dict ready for
    storage in a JSONField.
    """
    if not plain:
        return {}
    fernet = _get_fernet()
    raw = json.dumps(plain, default=str).encode('utf-8')
    token = fernet.encrypt(raw).decode('ascii')
    return {
        '_encrypted': True,
        '_version': 1,
        'payload': token,
    }


def decrypt_credentials(stored: Any) -> dict:
    """
    Decrypt a wrapped credentials dict. If the input is not wrapped
    (legacy plaintext), returns it as-is. Invalid payload returns {}.
    """
    if not stored:
        return {}
    if not isinstance(stored, dict):
        return {}
    if not stored.get('_encrypted'):
        # Legacy / plaintext — pass through
        return {k: v for k, v in stored.items() if not k.startswith('_')}
    token = stored.get('payload')
    if not token:
        return {}
    try:
        fernet = _get_fernet()
        raw = fernet.decrypt(token.encode('ascii'))
        return json.loads(raw.decode('utf-8'))
    except Exception as exc:
        logger.error('Credential decryption failed: %s', exc)
        return {}


def is_encrypted(stored: Any) -> bool:
    return bool(isinstance(stored, dict) and stored.get('_encrypted'))


def migrate_plaintext_row(connection) -> bool:
    """
    One-shot in-place re-encryption of a single ChannelConnection row
    that's still in plaintext. Returns True if the row was migrated.

    Safe to call repeatedly — no-op when already encrypted.
    """
    if is_encrypted(connection.credentials):
        return False
    if not connection.credentials:
        return False
    encrypted = encrypt_credentials(connection.credentials)
    connection.credentials = encrypted
    connection.save(update_fields=['credentials', 'updated_at'])
    return True
