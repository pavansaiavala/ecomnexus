"""
Thin facade around `HSNClassifier` that wires the production Gemini AI
backend in by default.

Callers (Product.save(), the nightly task, the review endpoints, and the
admin command) should all go through `classify_sku` so that the AI
backend wiring + tenant plumbing lives in exactly one place.

For tests, pass `ai_backend=None` to the classifier directly — or call
`classify_sku(product, tenant, ai_backend=None)` which forwards that
through.
"""
from __future__ import annotations

import logging
from typing import Callable, Optional

from apps.nexus_finance.tax_engine.hsn_classifier import HSNClassifier, HSNResult

logger = logging.getLogger(__name__)


_SENTINEL = object()


def _default_ai_backend(tenant):
    """
    Build the tenant-bound Gemini callable. Lazy-imported so that
    `nexus_finance` doesn't statically depend on `nexus_zeron` at import
    time (which would create a cycle through AIDecisionLog).
    """
    try:
        from apps.nexus_zeron.services.hsn_backend import classify_hsn_via_ai
    except Exception:
        logger.exception('hsn_backend import failed — AI tier disabled')
        return None

    def _backend(product):
        return classify_hsn_via_ai(product, tenant=tenant)

    return _backend


def classify_sku(
    product,
    tenant=None,
    ai_backend: Optional[Callable] = _SENTINEL,  # type: ignore[assignment]
) -> HSNResult:
    """
    Classify a single product's HSN code.

    Parameters
    ----------
    product : Product-like
        Must have `hsn_code`, `name`, `description`, `category`, `sku`.
    tenant : Tenant or None
        Used for per-tenant AI budget tracking, cache keying, and
        AIDecisionLog attribution.
    ai_backend : Callable | None | _SENTINEL
        * Omitted → default Gemini backend.
        * Explicit None → AI tier is skipped (classifier falls to FALLBACK).
        * Callable → used as-is (useful for tests that want to stub).
    """
    if ai_backend is _SENTINEL:
        backend = _default_ai_backend(tenant)
    else:
        backend = ai_backend  # type: ignore[assignment]

    classifier = HSNClassifier(ai_backend=backend)
    return classifier.classify(product)
