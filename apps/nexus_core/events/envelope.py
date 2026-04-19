"""
Canonical event envelope. Every event across every module conforms to this shape.
"""
from __future__ import annotations

import json
import uuid
from dataclasses import dataclass, field, asdict
from datetime import datetime, timezone
from typing import Any, Optional


def _utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _new_event_id() -> str:
    return f"evt_{uuid.uuid4().hex}"


@dataclass
class EventEnvelope:
    """
    The canonical envelope. Contains metadata and payload.
    Every event published to the bus conforms to this shape.
    """
    event_id: str
    event_type: str
    event_version: str
    tenant_id: Optional[str]
    entity_type: Optional[str]
    entity_id: Optional[str]
    occurred_at: str
    published_at: str
    source: str
    payload: dict
    causation_id: Optional[str] = None
    correlation_id: Optional[str] = None
    metadata: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        return asdict(self)

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), default=str)

    @classmethod
    def from_dict(cls, data: dict) -> "EventEnvelope":
        return cls(**{k: v for k, v in data.items() if k in cls.__annotations__})


@dataclass
class Event:
    """
    Slim builder for creating envelopes. Callers populate what they know;
    the bus fills in the rest.
    """
    event_type: str
    payload: dict
    tenant_id: Optional[str] = None
    entity_type: Optional[str] = None
    entity_id: Optional[str] = None
    event_version: str = "1"
    source: str = "unknown"
    causation_id: Optional[str] = None
    correlation_id: Optional[str] = None
    metadata: dict = field(default_factory=dict)

    def seal(self) -> EventEnvelope:
        now = _utcnow_iso()
        return EventEnvelope(
            event_id=_new_event_id(),
            event_type=self.event_type,
            event_version=self.event_version,
            tenant_id=self.tenant_id,
            entity_type=self.entity_type,
            entity_id=self.entity_id,
            occurred_at=now,
            published_at=now,
            source=self.source,
            payload=self.payload,
            causation_id=self.causation_id,
            correlation_id=self.correlation_id,
            metadata=self.metadata,
        )
