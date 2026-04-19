"""
Event Bus implementation. Thin wrapper over Redis Streams with graceful
fallback to in-process dispatch when Redis is unavailable (for dev + tests).
"""
from __future__ import annotations

import logging
from collections import defaultdict
from typing import Callable, Dict, List, Optional

from .envelope import Event, EventEnvelope
from .schemas import SchemaRegistry

logger = logging.getLogger(__name__)

_STREAM_KEY = "events:global"
_TYPE_STREAM_PREFIX = "events:type:"


class EventBus:
    """
    Singleton bus. Writes events to Redis Streams for async consumption,
    and also fires registered in-process handlers synchronously.

    Register handlers at module import time (apps/xxx/signals.py style).
    """
    _handlers: Dict[str, List[Callable[[EventEnvelope], None]]] = defaultdict(list)
    _redis_client = None

    @classmethod
    def _get_redis(cls):
        if cls._redis_client is None:
            try:
                from django.conf import settings
                import redis
                url = getattr(settings, 'REDIS_URL', 'redis://localhost:6379/0')
                cls._redis_client = redis.from_url(url)
            except Exception as exc:
                logger.warning('Redis unavailable for event bus: %s', exc)
                cls._redis_client = False  # sentinel — don't retry this request
        return cls._redis_client if cls._redis_client is not False else None

    @classmethod
    def publish(cls, envelope: EventEnvelope) -> str:
        # Validate envelope payload against registered schema
        try:
            SchemaRegistry.validate(envelope.event_type, envelope.payload)
        except ValueError as e:
            logger.error('Event schema violation: %s', e)
            raise

        # Write to Redis Streams if available
        client = cls._get_redis()
        if client is not None:
            try:
                data = {k: str(v) if v is not None else '' for k, v in envelope.to_dict().items()}
                client.xadd(_STREAM_KEY, data)
                client.xadd(f"{_TYPE_STREAM_PREFIX}{envelope.event_type}", data)
            except Exception as exc:
                logger.warning('Redis publish failed: %s — falling back to in-process dispatch', exc)

        # Fire in-process handlers
        for handler in cls._handlers.get(envelope.event_type, []):
            try:
                handler(envelope)
            except Exception:
                logger.exception('Handler failed for event %s', envelope.event_type)

        return envelope.event_id

    @classmethod
    def subscribe(cls, event_type: str, handler: Callable[[EventEnvelope], None]) -> None:
        cls._handlers[event_type].append(handler)

    @classmethod
    def unsubscribe(cls, event_type: str, handler: Callable) -> None:
        if handler in cls._handlers.get(event_type, []):
            cls._handlers[event_type].remove(handler)

    @classmethod
    def clear_handlers(cls) -> None:
        """For tests only."""
        cls._handlers.clear()


def publish(
    event_type: str,
    payload: dict,
    tenant_id: Optional[str] = None,
    entity_type: Optional[str] = None,
    entity_id: Optional[str] = None,
    source: str = 'unknown',
    **metadata,
) -> str:
    """Convenience shortcut. Builds the envelope, seals it, publishes it."""
    envelope = Event(
        event_type=event_type,
        payload=payload,
        tenant_id=str(tenant_id) if tenant_id else None,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id else None,
        source=source,
        metadata=metadata,
    ).seal()
    return EventBus.publish(envelope)


def subscribe(event_type: str, consumer_group: str = 'default'):
    """
    Decorator. Registers the wrapped function as an in-process handler
    for the given event type. `consumer_group` is accepted for API parity
    with future Celery-based dispatch but currently ignored in-process.
    """
    def _decorator(fn: Callable[[EventEnvelope], None]):
        EventBus.subscribe(event_type, fn)
        return fn
    return _decorator
