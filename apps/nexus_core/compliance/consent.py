"""
Consent ledger helper. Higher-level interface over the ConsentRecord model.

Every record is append-only. A new consent event (grant or revoke) writes a
new row; the latest row per (tenant, subject, purpose) is the current state.
"""
from __future__ import annotations

import hashlib
from typing import Optional


def _hash_subject_id(subject_id: str) -> str:
    """Return a SHA-256 hex of the subject id for cases where we prefer
    not to store the raw identifier but still want consistent lookups."""
    if not subject_id:
        return ''
    return hashlib.sha256(str(subject_id).encode('utf-8')).hexdigest()


def record_consent(
    tenant,
    subject_type: str,
    subject_id: str,
    purpose: str,
    action: str,
    ip: str = '',
    user_agent: str = '',
    version: str = '',
    metadata: Optional[dict] = None,
):
    """
    Append a consent-ledger row.

    Args:
        tenant: Tenant instance
        subject_type: 'customer' | 'user' | 'vendor' | …
        subject_id: UUID or phone/email hash
        purpose: 'marketing' | 'analytics' | 'whatsapp_transactional' | …
        action: 'GRANTED' | 'REVOKED'
        ip, user_agent: request metadata
        version: ToS or privacy-policy version
        metadata: arbitrary dict

    Returns the created ConsentRecord row.
    """
    from apps.nexus_core.models import ConsentRecord
    return ConsentRecord.objects.create(
        tenant=tenant,
        subject_type=(subject_type or '').lower()[:30],
        subject_id=str(subject_id or '')[:128],
        purpose=(purpose or '').lower()[:50],
        action=(action or '').upper()[:10],
        ip=(ip or '')[:64],
        user_agent=(user_agent or '')[:500],
        version=(version or '')[:40],
        metadata=metadata or {},
    )


def current_consent(
    tenant,
    subject_type: str,
    subject_id: str,
    purpose: str,
) -> str:
    """Returns the latest action ('GRANTED' | 'REVOKED' | '') for this scope."""
    from apps.nexus_core.models import ConsentRecord
    row = ConsentRecord.objects.filter(
        tenant=tenant,
        subject_type=(subject_type or '').lower()[:30],
        subject_id=str(subject_id or '')[:128],
        purpose=(purpose or '').lower()[:50],
    ).order_by('-created_at').first()
    return row.action if row else ''


def is_granted(tenant, subject_type: str, subject_id: str, purpose: str) -> bool:
    return current_consent(tenant, subject_type, subject_id, purpose) == 'GRANTED'
