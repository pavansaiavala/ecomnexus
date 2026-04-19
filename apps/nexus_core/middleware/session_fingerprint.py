"""
Session fingerprinting middleware.

On each authenticated request:
  1. Compute a fingerprint from (IP prefix, User-Agent).
  2. Compare against the UserSession row keyed by the current JWT hash.
  3. If the fingerprint changed sharply (different /24 + different UA
     browser family), log a SecurityAlert and optionally revoke the
     session. Controlled by settings.NEXUS_SESSION_LOCK_ON_FINGERPRINT_MISMATCH
     (default False — log-only in Phase 1; full revoke is Phase 8).

This is informational / alerting today. The ActionDispatcher + SIEM
side of things wire it into incident response.
"""
from __future__ import annotations

import hashlib
import logging

logger = logging.getLogger('nexus.security')


def _ua_family(user_agent: str) -> str:
    """Coarse browser family — Chrome/Firefox/Safari/Edge/Other."""
    ua = (user_agent or '').lower()
    if 'edg/' in ua or 'edge' in ua:
        return 'edge'
    if 'chrome' in ua:
        return 'chrome'
    if 'firefox' in ua:
        return 'firefox'
    if 'safari' in ua and 'chrome' not in ua:
        return 'safari'
    if 'mobile' in ua or 'android' in ua or 'iphone' in ua:
        return 'mobile'
    return 'other'


def _ip_prefix(ip: str) -> str:
    """Return /24 prefix for IPv4, /48 for IPv6 — broad enough to
    tolerate NAT hops while still catching country-jumps."""
    if not ip:
        return ''
    if ':' in ip:
        parts = ip.split(':')
        return ':'.join(parts[:3])
    parts = ip.split('.')
    return '.'.join(parts[:3]) if len(parts) == 4 else ip


def _client_ip(request) -> str:
    xff = request.META.get('HTTP_X_FORWARDED_FOR')
    if xff:
        return xff.split(',')[0].strip()
    return request.META.get('REMOTE_ADDR', '')


def _compute_fingerprint(ip: str, ua: str) -> str:
    key = f'{_ip_prefix(ip)}|{_ua_family(ua)}'
    return hashlib.sha256(key.encode('utf-8')).hexdigest()[:32]


class SessionFingerprintMiddleware:
    """
    Lightweight middleware — runs on every request AFTER authentication.

    If the authenticated user's JWT session row on UserSession shows a
    different fingerprint than the current request, emit a warning and
    (optionally) flag the session for revocation.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        self._check_fingerprint(request)
        return response

    def _check_fingerprint(self, request) -> None:
        try:
            user = getattr(request, 'user', None)
            if user is None or not getattr(user, 'is_authenticated', False):
                return

            # Only for JWT-authenticated requests — skip admin / API-key
            auth_header = request.META.get('HTTP_AUTHORIZATION', '')
            if not auth_header.lower().startswith('bearer '):
                return

            raw_token = auth_header.split(' ', 1)[1].strip()
            token_hash = hashlib.sha256(raw_token.encode('utf-8')).hexdigest()

            from apps.nexus_core.models import UserSession
            session = UserSession.objects.filter(
                user=user, access_token_hash=token_hash, is_active=True,
            ).first()
            if session is None:
                return  # Not tracked — skip silently

            ip = _client_ip(request)
            ua = request.headers.get('User-Agent', '')
            current_fp = _compute_fingerprint(ip, ua)

            # device_fingerprint may be blank for pre-existing sessions;
            # in that case, lazy-populate it without alerting.
            stored = session.device_fingerprint or ''
            if not stored:
                session.device_fingerprint = current_fp
                session.ip_address = ip or None
                session.user_agent = (ua or '')[:500]
                session.save(update_fields=['device_fingerprint', 'ip_address', 'user_agent', 'updated_at'])
                return

            if stored != current_fp:
                logger.warning(
                    'Session fingerprint mismatch: user=%s session=%s '
                    'stored_fp=%s current_fp=%s ip=%s ua_family=%s',
                    user.pk, session.pk, stored, current_fp, ip, _ua_family(ua),
                )
                self._maybe_lock(session)
        except Exception:
            # Never let fingerprinting break a request
            logger.exception('Session fingerprint check failed')

    def _maybe_lock(self, session) -> None:
        try:
            from django.conf import settings
            from django.utils import timezone
            should_lock = getattr(
                settings, 'NEXUS_SESSION_LOCK_ON_FINGERPRINT_MISMATCH', False,
            )
            if not should_lock:
                return
            session.is_active = False
            session.revoked_at = timezone.now()
            session.revoked_reason = 'SECURITY_ALERT'
            session.save(update_fields=['is_active', 'revoked_at', 'revoked_reason', 'updated_at'])
            logger.warning('Session %s revoked due to fingerprint mismatch', session.pk)
        except Exception:
            logger.exception('Session lock failed')
