"""
Audit logging for all channel sync operations.

Writes ChannelPushLog and ChannelWebhookLog entries with correlation IDs.
Truncates sensitive data before persistence.
"""
from __future__ import annotations

import copy
import logging
import uuid
from contextvars import ContextVar
from typing import Any, Dict, Optional

from apps.nexus_channels.models import ChannelConnection, ChannelPushLog, ChannelWebhookLog

logger = logging.getLogger(__name__)

# Thread-safe correlation ID propagation
_correlation_id: ContextVar[Optional[str]] = ContextVar('sync_correlation_id', default=None)


SENSITIVE_KEYS = {
    'password', 'token', 'access_token', 'refresh_token', 'api_key', 'secret',
    'client_secret', 'authorization', 'cookie', 'set-cookie', 'x-api-key',
    'x-shopify-access-token', 'credentials', 'auth',
}


def set_correlation_id(cid: Optional[str] = None) -> str:
    """Set (or generate) correlation ID for current context."""
    if cid is None:
        cid = str(uuid.uuid4())[:16]
    _correlation_id.set(cid)
    return cid


def get_correlation_id() -> Optional[str]:
    return _correlation_id.get()


def _scrub_sensitive(data: Any) -> Any:
    """Recursively redact sensitive keys from dicts/lists."""
    if isinstance(data, dict):
        result = {}
        for k, v in data.items():
            k_lower = str(k).lower()
            if any(s in k_lower for s in SENSITIVE_KEYS):
                result[k] = '***REDACTED***'
            else:
                result[k] = _scrub_sensitive(v)
        return result
    if isinstance(data, list):
        return [_scrub_sensitive(item) for item in data]
    return data


def _truncate_string(value: Any, max_len: int = 5000) -> Any:
    """Truncate long strings in payload."""
    if isinstance(value, str) and len(value) > max_len:
        return value[:max_len] + '... [truncated]'
    return value


def _prepare_payload(data: Any) -> Any:
    """Scrub + truncate for storage."""
    scrubbed = _scrub_sensitive(data)
    if isinstance(scrubbed, dict):
        return {k: _truncate_string(v) for k, v in scrubbed.items()}
    if isinstance(scrubbed, list):
        return [_truncate_string(item) for item in scrubbed]
    return _truncate_string(scrubbed)


class SyncLogger:
    """Log every outbound push and inbound webhook."""

    def __init__(self, connection: ChannelConnection):
        self.connection = connection
        self.correlation_id = get_correlation_id()

    # --- Outbound pushes ---

    def log_push(
        self,
        push_type: str,
        entity_id: Optional[str] = None,
        request_payload: Optional[Dict] = None,
        response_status: Optional[int] = None,
        response_body: Optional[Any] = None,
        success: bool = False,
        error_message: str = '',
        attempt_count: int = 1,
    ) -> ChannelPushLog:
        log = ChannelPushLog.objects.create(
            tenant=self.connection.tenant,
            connection=self.connection,
            push_type=push_type,
            entity_id=entity_id,
            request_payload=_prepare_payload(request_payload or {}),
            response_status=response_status,
            response_body=_prepare_payload(response_body or {}),
            success=success,
            attempt_count=attempt_count,
            error_message=error_message[:2000],
        )
        logger.debug(
            "[cid=%s] Push logged: %s %s success=%s",
            self.correlation_id,
            push_type,
            entity_id,
            success,
        )
        return log

    def log_push_attempt(self, existing_log_id: str, error_message: str) -> None:
        """Increment attempt count on retry."""
        from django.db.models import F
        ChannelPushLog.objects.filter(id=existing_log_id).update(
            attempt_count=F('attempt_count') + 1,
            error_message=error_message[:2000],
        )

    # --- Inbound webhooks ---

    def log_webhook(
        self,
        event_type: str,
        channel_event_id: str = '',
        payload: Optional[Dict] = None,
        signature_valid: bool = False,
        processing_result: str = 'PENDING',
        processing_error: str = '',
    ) -> ChannelWebhookLog:
        log = ChannelWebhookLog.objects.create(
            tenant=self.connection.tenant,
            connection=self.connection,
            event_type=event_type,
            channel_event_id=channel_event_id,
            payload=_prepare_payload(payload or {}),
            signature_valid=signature_valid,
            processing_result=processing_result,
            processing_error=processing_error[:2000],
        )
        logger.debug(
            "[cid=%s] Webhook logged: %s evt=%s sig_ok=%s",
            self.correlation_id,
            event_type,
            channel_event_id,
            signature_valid,
        )
        return log

    def mark_webhook_processed(
        self,
        log_id: str,
        result: str = 'SUCCESS',
        error: str = '',
    ) -> None:
        from django.utils import timezone
        ChannelWebhookLog.objects.filter(id=log_id).update(
            processed_at=timezone.now(),
            processing_result=result,
            processing_error=error[:2000],
        )
