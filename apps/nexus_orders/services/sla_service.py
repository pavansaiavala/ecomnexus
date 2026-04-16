"""
SLAService — manages order shipping and delivery SLA deadlines.

SLA Deadlines:
  sla_ship_deadline    = confirmed_at + sla_ship_hours (default 24h)
  sla_deliver_deadline = confirmed_at + sla_deliver_hours (default 96h)

Redis Sorted Set (per DSA Section 2.3):
  Key:    sla:ship:{tenant_id}
  Score:  sla_ship_deadline as Unix epoch float
  Member: order_id (string UUID)

ZADD on confirmation. ZREM on dispatch, deliver, or cancel.
ZRANGEBYSCORE for O(log N + K) range queries in the 5-min evaluation cron.
"""

import logging
import time

from django.utils import timezone

logger = logging.getLogger(__name__)

_SLA_KEY_PREFIX = 'sla:ship'


class SLAService:

    @classmethod
    def set_deadlines(cls, order) -> None:
        """
        Called when order reaches CONFIRMED.
        Sets sla_ship_deadline + sla_deliver_deadline on Order.
        Adds order_id to Redis sorted set scored by deadline epoch.
        """
        from apps.nexus_core.models import TenantSettings
        from datetime import timedelta

        now = timezone.now()
        ship_hours    = int(TenantSettings.get(order.tenant, 'sla_ship_hours', 24))
        deliver_hours = int(TenantSettings.get(order.tenant, 'sla_deliver_hours', 96))

        order.sla_ship_deadline    = now + timedelta(hours=ship_hours)
        order.sla_deliver_deadline = now + timedelta(hours=deliver_hours)
        order.save(update_fields=[
            'sla_ship_deadline', 'sla_deliver_deadline', 'updated_at'
        ])

        cls._zadd(order.tenant.id, str(order.id), order.sla_ship_deadline.timestamp())
        logger.debug(
            'SLA deadlines set for order %s: ship=%s deliver=%s',
            order.order_number, order.sla_ship_deadline, order.sla_deliver_deadline,
        )

    @classmethod
    def remove_from_queue(cls, order) -> None:
        """Remove order from SLA sorted set. Call on dispatch, deliver, cancel."""
        cls._zrem(order.tenant.id, str(order.id))

    @classmethod
    def get_approaching_orders(cls, tenant, lookahead_minutes: int = 30) -> list[str]:
        """
        Returns order IDs with SLA deadline within the next lookahead_minutes.
        Uses ZRANGEBYSCORE 0..(now+lookahead) for O(log N + K) scan.
        Returns [] silently on any Redis failure.
        """
        try:
            from django.core.cache import caches
            rc = caches['default'].client.get_client()
            key = f'{_SLA_KEY_PREFIX}:{tenant.id}'
            upper = time.time() + (lookahead_minutes * 60)
            members = rc.zrangebyscore(key, 0, upper)
            return [m.decode() if isinstance(m, bytes) else m for m in members]
        except Exception:
            logger.exception(
                'SLAService.get_approaching_orders failed for tenant %s', tenant.id
            )
            return []

    @classmethod
    def _zadd(cls, tenant_id, order_id: str, score: float) -> None:
        try:
            from django.core.cache import caches
            rc = caches['default'].client.get_client()
            rc.zadd(f'{_SLA_KEY_PREFIX}:{tenant_id}', {order_id: score})
        except Exception:
            logger.exception('SLAService._zadd failed for order %s', order_id)

    @classmethod
    def _zrem(cls, tenant_id, order_id: str) -> None:
        try:
            from django.core.cache import caches
            rc = caches['default'].client.get_client()
            rc.zrem(f'{_SLA_KEY_PREFIX}:{tenant_id}', order_id)
        except Exception:
            logger.exception('SLAService._zrem failed for order %s', order_id)
