"""
Event schema registry. Declares the payload shape for each event type.

For now this is lightweight — it records required keys. A future version
can load JSON Schema files from disk and validate via `jsonschema`.
"""
from __future__ import annotations

from typing import Dict, List


class SchemaRegistry:
    """
    Simple in-process registry: event_type → list of required payload keys.

    To register a schema at module import time:
        from apps.nexus_core.events.schemas import SchemaRegistry
        SchemaRegistry.register('order.created', required=['order_id', 'customer_id'])
    """
    _registry: Dict[str, List[str]] = {}

    @classmethod
    def register(cls, event_type: str, required: List[str]) -> None:
        cls._registry[event_type] = required

    @classmethod
    def get(cls, event_type: str) -> List[str]:
        return cls._registry.get(event_type, [])

    @classmethod
    def validate(cls, event_type: str, payload: dict) -> None:
        required = cls.get(event_type)
        missing = [k for k in required if k not in payload]
        if missing:
            raise ValueError(
                f"Event {event_type} is missing required payload keys: {missing}"
            )

    @classmethod
    def all_events(cls) -> List[str]:
        return sorted(cls._registry.keys())


# Register core event schemas. Modules register their own schemas at app-ready time.
SchemaRegistry.register('order.created', ['order_id'])
SchemaRegistry.register('order.status_changed', ['order_id', 'from_status', 'to_status'])
SchemaRegistry.register('order.cancelled', ['order_id', 'reason'])
SchemaRegistry.register('payment.captured', ['payment_id', 'order_id', 'amount_paise'])
SchemaRegistry.register('payment.refunded', ['payment_id', 'amount_paise'])
SchemaRegistry.register('inventory.balance.changed', ['sku', 'new_qty', 'warehouse'])
SchemaRegistry.register('shipment.status_changed', ['shipment_id', 'status'])
SchemaRegistry.register('shipment.ndr_received', ['shipment_id', 'reason'])
SchemaRegistry.register('invoice.irn_generated', ['invoice_id', 'irn'])
SchemaRegistry.register('channel.webhook.received', ['connection_id', 'event_type'])
SchemaRegistry.register('channel.health.degraded', ['connection_id', 'reason'])
