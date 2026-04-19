"""
AI decision log wrapper. Every AI call goes through log_decision() so we
capture cost, latency, confidence, and human overrides uniformly.

Usage:
    from apps.nexus_core.ai_decisions import log_decision

    with log_decision(tenant, feature='hsn_classify', model='gemini-flash') as rec:
        result = gemini.generate(...)
        rec.set_output(result.to_dict(), confidence=result.confidence, cost_paise=20)
"""
from .service import log_decision, record_override, DecisionRecorder

__all__ = ['log_decision', 'record_override', 'DecisionRecorder']
