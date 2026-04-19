"""
Event Bus — centralized publish/subscribe for cross-module coordination.

Usage:
    from apps.nexus_core.events import publish, subscribe

    publish('order.created', {'order_id': str(order.id), ...}, tenant_id=tenant.id)

    @subscribe('order.created', consumer_group='inventory')
    def reserve_stock(event):
        ...
"""
from .envelope import Event, EventEnvelope
from .bus import publish, subscribe, EventBus
from .schemas import SchemaRegistry

__all__ = ['Event', 'EventEnvelope', 'publish', 'subscribe', 'EventBus', 'SchemaRegistry']
