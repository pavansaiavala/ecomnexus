"""
AI Decision logging service.
"""
from __future__ import annotations

import logging
import time
from contextlib import contextmanager
from typing import Optional

logger = logging.getLogger(__name__)


class DecisionRecorder:
    """Mutable recorder attached to the with-block context."""

    def __init__(self, tenant, feature: str, model: str, input_payload: dict):
        self.tenant = tenant
        self.feature = feature
        self.model = model
        self.input_payload = input_payload or {}
        self.output_payload: dict = {}
        self.confidence: Optional[float] = None
        self.cost_paise: int = 0
        self.cache_hit: bool = False
        self.failed: bool = False

    def set_output(self, output: dict, confidence: Optional[float] = None,
                   cost_paise: int = 0, cache_hit: bool = False):
        self.output_payload = output or {}
        self.confidence = confidence
        self.cost_paise = cost_paise
        self.cache_hit = cache_hit

    def mark_failed(self, error: str):
        self.failed = True
        self.output_payload = {'error': error}


@contextmanager
def log_decision(tenant, feature: str, model: str, input_payload: Optional[dict] = None):
    """
    Context manager. Times the call and persists an AIDecisionLog row on exit.
    """
    rec = DecisionRecorder(tenant, feature, model, input_payload or {})
    started = time.perf_counter()
    try:
        yield rec
    except Exception as exc:
        rec.mark_failed(str(exc))
        raise
    finally:
        latency_ms = int((time.perf_counter() - started) * 1000)
        try:
            from apps.nexus_core.models import AIDecisionLog
            AIDecisionLog.objects.create(
                tenant=tenant,
                feature=rec.feature,
                model=rec.model,
                input=rec.input_payload,
                output=rec.output_payload,
                confidence=rec.confidence,
                latency_ms=latency_ms,
                cost_paise=rec.cost_paise,
                cache_hit=rec.cache_hit,
            )
        except Exception:
            logger.exception('Failed to persist AIDecisionLog')


def record_override(decision_log_id, human_value: dict, reason: str = '') -> None:
    """Attach a human override to a previously-logged decision."""
    from apps.nexus_core.models import AIDecisionLog
    AIDecisionLog.objects.filter(pk=decision_log_id).update(
        human_override=True,
        human_override_value=human_value,
        override_reason=reason,
    )
