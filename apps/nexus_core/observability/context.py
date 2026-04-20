"""
Request-scoped logging context using contextvars.

Middleware calls set_log_context(request_id=..., tenant_id=...,
user_id=..., path=...); structured logger reads them via
get_log_context().
"""
from __future__ import annotations

import contextvars

_log_ctx: contextvars.ContextVar[dict] = contextvars.ContextVar(
    'nexus_log_context', default={}
)


def set_log_context(**kwargs) -> None:
    current = dict(_log_ctx.get() or {})
    current.update({k: v for k, v in kwargs.items() if v is not None})
    _log_ctx.set(current)


def get_log_context() -> dict:
    return dict(_log_ctx.get() or {})


def reset_log_context() -> None:
    _log_ctx.set({})
