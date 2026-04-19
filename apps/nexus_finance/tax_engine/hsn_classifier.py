"""
HSN classifier. Tiered lookup:
  1. Manual: product.hsn_code if set
  2. Category: product.category.hsn_code if set
  3. AI suggestion (Gemini Flash by default, overridable)
  4. Fallback: low-confidence default with review flag
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Callable, Optional

logger = logging.getLogger(__name__)


@dataclass
class HSNResult:
    hsn: str
    confidence: float
    source: str                     # 'MANUAL' | 'CATEGORY' | 'AI' | 'FALLBACK'
    reasoning: str = ''
    suggested_gst_rate: Optional[int] = None
    alternatives: list = field(default_factory=list)
    requires_human_review: bool = False


class HSNClassifier:
    """
    Usage:
        classifier = HSNClassifier(ai_backend=my_fn)
        result = classifier.classify(product)
    """

    AI_CONFIDENCE_THRESHOLD = 0.85
    FALLBACK_HSN = '9999'
    FALLBACK_RATE = 18

    def __init__(self, ai_backend: Optional[Callable] = None):
        self._ai = ai_backend

    def classify(self, product) -> HSNResult:
        # Tier 1 — manual
        manual = getattr(product, 'hsn_code', None)
        if manual:
            return HSNResult(hsn=manual, confidence=1.0, source='MANUAL')

        # Tier 2 — category
        category = getattr(product, 'category', None)
        cat_hsn = getattr(category, 'hsn_code', None) if category else None
        if cat_hsn:
            return HSNResult(hsn=cat_hsn, confidence=0.95, source='CATEGORY')

        # Tier 3 — AI
        if self._ai is not None:
            try:
                ai_result = self._ai(product)
                if ai_result and ai_result.confidence >= self.AI_CONFIDENCE_THRESHOLD:
                    ai_result.source = 'AI'
                    return ai_result
                if ai_result:
                    ai_result.source = 'AI'
                    ai_result.requires_human_review = True
                    return ai_result
            except Exception as exc:
                logger.warning('HSN AI backend failed: %s', exc)

        # Tier 4 — fallback
        return HSNResult(
            hsn=self.FALLBACK_HSN,
            confidence=0.3,
            source='FALLBACK',
            reasoning='No manual HSN, no category HSN, AI unavailable or low confidence',
            suggested_gst_rate=self.FALLBACK_RATE,
            requires_human_review=True,
        )
