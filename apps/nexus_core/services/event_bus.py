"""
Platform event bus using Redis Streams.

Design:
- One stream per tenant: stream:events:{tenant_id}
- Each message: {event_type, entity_type, entity_id, payload, published_at}
- Consumer group: workflow_engine
- Consumer ID: celery_worker_{worker_id}
- Max stream length: 10,000 messages (MAXLEN ~)
- Message TTL: messages are ACK'd and trimmed after processing
"""

import json
import logging
import time
import uuid

logger = logging.getLogger(__name__)

STREAM_PREFIX = 'stream:events'
CONSUMER_GROUP = 'workflow_engine'
MAX_STREAM_LEN = 10_000
BATCH_SIZE = 50          # messages to read per consume() call
BLOCK_MS = 0             # non-blocking reads (Celery Beat drives consumption)


class EventBus:
    """
    Publishes platform events to per-tenant Redis Streams.
    Caches active rules by tenant+trigger_event for fast lookups.
    """

    RULE_CACHE_TTL = 300  # 5 minutes

    @classmethod
    def get_cached_rules(cls, tenant_id: str, event_type: str) -> list:
        """
        Get active rules for this event_type, cached by tenant+event.
        Cache key: rules:{tenant_id}:{event_type}
        Returns: list of rule dicts sorted by priority
        """
        try:
            from django.core.cache import caches
            redis_client = caches['default'].client.get_client()
            cache_key = f'rules:{tenant_id}:{event_type}'

            # Try cache first
            cached = redis_client.get(cache_key)
            if cached:
                import json
                return json.loads(cached)

            # Cache miss — fetch from DB
            from apps.nexus_core.models import WorkflowRule
            rules = list(
                WorkflowRule.objects.filter(
                    tenant_id=tenant_id,
                    trigger_event=event_type,
                    is_active=True,
                ).values('id', 'name', 'trigger_event', 'conditions',
                         'condition_logic', 'actions', 'priority',
                         'execution_count', 'last_triggered_at',
                         'created_by_id').order_by('priority')
            )

            # Store in cache
            redis_client.setex(cache_key, cls.RULE_CACHE_TTL, json.dumps(rules, default=str))
            return rules

        except Exception:
            logger.exception('get_cached_rules failed for %s:%s', tenant_id, event_type)
            return []

    @classmethod
    def invalidate_rule_cache(cls, tenant_id: str, event_type: str = None):
        """
        Invalidate rule cache for tenant+event (all events if event_type=None).
        Called from WorkflowRule post_save signal.
        """
        try:
            from django.core.cache import caches
            redis_client = caches['default'].client.get_client()

            if event_type:
                cache_key = f'rules:{tenant_id}:{event_type}'
                redis_client.delete(cache_key)
                logger.debug('Invalidated rule cache: %s', cache_key)
            else:
                # Invalidate all rules for this tenant
                pattern = f'rules:{tenant_id}:*'
                for key in redis_client.scan_iter(match=pattern):
                    redis_client.delete(key)
                logger.debug('Invalidated all rule caches for tenant %s', tenant_id)

        except Exception:
            logger.exception('invalidate_rule_cache failed')

    @classmethod
    def publish(
        cls,
        tenant,
        event_type: str,
        entity_type: str,
        entity_id: str,
        payload: dict = None,
    ) -> str | None:
        """
        Publish an event to the tenant's Redis Stream.

        Returns: Redis message ID (str) or None on error.
        """
        try:
            from django.core.cache import caches
            redis_client = caches['default'].client.get_client()
            stream_key = f'{STREAM_PREFIX}:{tenant.id}'

            message = {
                'event_type': event_type,
                'entity_type': entity_type,
                'entity_id': str(entity_id),
                'tenant_id': str(tenant.id),
                'payload': json.dumps(payload or {}),
                'published_at': str(time.time()),
            }

            message_id = redis_client.xadd(
                stream_key,
                message,
                maxlen=MAX_STREAM_LEN,
                approximate=True,
            )

            logger.debug(
                'EventBus published %s on %s:%s (msg_id=%s)',
                event_type, entity_type, entity_id, message_id,
            )
            return message_id

        except Exception:
            logger.exception(
                'EventBus.publish failed: event_type=%s entity=%s:%s',
                event_type, entity_type, entity_id,
            )
            return None

    @classmethod
    def ensure_consumer_group(cls, tenant_id: str):
        """
        Create the consumer group if it doesn't exist.
        Called lazily before first consume() for a tenant.
        """
        try:
            from django.core.cache import caches
            redis_client = caches['default'].client.get_client()
            stream_key = f'{STREAM_PREFIX}:{tenant_id}'
            try:
                redis_client.xgroup_create(
                    stream_key,
                    CONSUMER_GROUP,
                    id='0',
                    mkstream=True,
                )
                logger.info('Created consumer group %s for stream %s', CONSUMER_GROUP, stream_key)
            except Exception as e:
                if 'BUSYGROUP' not in str(e):
                    raise
        except Exception:
            logger.exception('ensure_consumer_group failed for tenant %s', tenant_id)

    @classmethod
    def read_pending(cls, tenant_id: str, worker_id: str = None) -> list[dict]:
        """
        Read up to BATCH_SIZE unprocessed messages from the tenant's stream.
        Returns list of parsed message dicts.
        """
        from django.core.cache import caches
        redis_client = caches['default'].client.get_client()
        stream_key = f'{STREAM_PREFIX}:{tenant_id}'
        consumer_name = worker_id or f'worker_{uuid.uuid4().hex[:8]}'

        try:
            raw = redis_client.xreadgroup(
                CONSUMER_GROUP,
                consumer_name,
                {stream_key: '>'},
                count=BATCH_SIZE,
                block=BLOCK_MS,
            )
        except Exception:
            logger.exception('xreadgroup failed for tenant %s', tenant_id)
            return []

        if not raw:
            return []

        messages = []
        for _stream, entries in raw:
            for msg_id, fields in entries:
                try:
                    messages.append({
                        'msg_id': msg_id,
                        'stream_key': stream_key,
                        'consumer_name': consumer_name,
                        'event_type': fields.get(b'event_type', b'').decode(),
                        'entity_type': fields.get(b'entity_type', b'').decode(),
                        'entity_id': fields.get(b'entity_id', b'').decode(),
                        'tenant_id': fields.get(b'tenant_id', str(tenant_id).encode()).decode(),
                        'payload': json.loads(fields.get(b'payload', b'{}')),
                        'published_at': fields.get(b'published_at', b'').decode(),
                    })
                except Exception:
                    logger.exception('Failed to parse stream message %s', msg_id)

        return messages

    @classmethod
    def ack(cls, stream_key: str, msg_id: str):
        """Acknowledge a message so it is not re-delivered."""
        try:
            from django.core.cache import caches
            redis_client = caches['default'].client.get_client()
            redis_client.xack(stream_key, CONSUMER_GROUP, msg_id)
        except Exception:
            logger.exception('xack failed for msg %s', msg_id)
