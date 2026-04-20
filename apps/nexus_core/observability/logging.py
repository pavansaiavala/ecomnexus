"""
Structured JSON logging configuration.

Apply via Django LOGGING setting — see base.py.

Every log line becomes:
  {"ts": "...", "level": "INFO", "name": "nexus.orders",
   "msg": "Order confirmed", "request_id": "...", "tenant_id": "...",
   "user_id": "...", "path": "/api/orders/", "duration_ms": 42, ...}

Falls back to Django's default formatter if `python-json-logger` isn't
installed.
"""
from __future__ import annotations

import logging
from typing import Any


try:
    from pythonjsonlogger import jsonlogger  # type: ignore
    _JSON_AVAILABLE = True
except ImportError:
    _JSON_AVAILABLE = False


def _base_fields() -> dict:
    """Fields we always want in every record. Filter supplies the rest."""
    return {
        'ts': '',
        'level': '',
        'name': '',
        'msg': '',
    }


if _JSON_AVAILABLE:
    class NexusJsonFormatter(jsonlogger.JsonFormatter):
        """
        Adds request_id, tenant_id, user_id from the contextvars set by
        the tenant / audit middleware.
        """

        def add_fields(self, log_record: dict, record: logging.LogRecord, message_dict: dict):
            super().add_fields(log_record, record, message_dict)
            if not log_record.get('ts'):
                from datetime import datetime, timezone
                log_record['ts'] = datetime.now(timezone.utc).isoformat()
            log_record['level'] = record.levelname
            log_record['name'] = record.name

            # Pull context from contextvars if available
            try:
                from apps.nexus_core.observability.context import get_log_context
                for k, v in (get_log_context() or {}).items():
                    if v and k not in log_record:
                        log_record[k] = v
            except Exception:
                pass
else:
    class NexusJsonFormatter(logging.Formatter):  # type: ignore[no-redef]
        """Fallback when python-json-logger isn't available."""
        pass


def get_formatter() -> dict:
    """Return the LOGGING dict formatter entry."""
    if _JSON_AVAILABLE:
        return {
            '()': 'apps.nexus_core.observability.logging.NexusJsonFormatter',
            'format': '%(ts)s %(level)s %(name)s %(message)s',
        }
    return {
        'format': '%(asctime)s [%(levelname)s] %(name)s: %(message)s',
    }
