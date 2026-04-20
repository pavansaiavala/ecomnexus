"""
Gemini-backed HSN classifier — production AI backend injected into the
`HSNClassifier` when no manual override is present.

Design notes
------------
* We call Gemini Flash via the shared Zeron `run_inference` router with
  `provider_override='GEMINI'`. Redaction + per-tenant AI budget checks
  are already applied inside the router, so the callers here just shape
  the prompt and parse the response.
* Results are cached in Redis for 30 days keyed by
  `hsn:{tenant_id}:{sku_hash}` so repeated classifications of the same
  SKU inside the 30-day window don't burn tokens.
* Every call is wrapped in `log_decision(..., feature='hsn_classify')`
  so the AIDecisionLog rows exist for admin audit + human-override
  tracing.
* Output is validated for HSN format (4-8 digits, optional dots) and
  confidence is clamped into [0, 1]. If parsing fails we return None
  and let the classifier fall through to the FALLBACK tier.

System prompt is **tenant-agnostic** (GST/CBIC rules, conservative
threshold guidance) so it is safe to share. User input is PII-redacted
by the router before it ever leaves our VPC.
"""
from __future__ import annotations

import hashlib
import logging
import re
from typing import Any, Optional

from apps.nexus_finance.tax_engine.hsn_classifier import HSNResult

logger = logging.getLogger(__name__)


HSN_CACHE_TTL_SECONDS = 30 * 24 * 60 * 60  # 30 days
_HSN_REGEX = re.compile(r'^\d{4,8}(?:\.\d{1,4})?$')
_VALID_GST_RATES = {0, 3, 5, 12, 18, 28}


# ─── Prompt ──────────────────────────────────────────────────────────

HSN_SYSTEM_PROMPT = """You are an Indian GST HSN (Harmonised System of Nomenclature)
classifier. You map e-commerce products to the correct 4-, 6- or 8-digit HSN code
used in CBIC GST filings (GSTR-1 HSN Summary, e-invoicing IRP, e-way bills).

RULES
1. Output ONLY the 4-8 digit HSN code (digits only, or `NNNN.NNNN` decimal form).
   Never prepend country code, description, or any other text.
2. GST rate MUST be one of {0, 3, 5, 12, 18, 28}. Pick the slab that CBIC has
   published for that chapter; do not invent rates.
3. Be CONSERVATIVE about confidence:
   - >= 0.90 only when the product name + description unambiguously match a
     single CBIC chapter heading (e.g., a named pharmaceutical, a specific
     textile item with clear composition).
   - 0.70 - 0.89 when the chapter is clear but the sub-heading (6/8-digit)
     could plausibly be one of 2-3 alternatives.
   - < 0.70 when the product description is vague, ambiguous, or could
     reasonably fall under multiple CBIC chapters. Low confidence is FINE —
     it routes to human review, which is the safe outcome.
4. CBIC chapter heading reminders (non-exhaustive):
     Ch. 30 Pharmaceuticals    Ch. 33 Cosmetics / perfumery
     Ch. 39 Plastics           Ch. 42 Leather goods
     Ch. 48 Paper products     Ch. 49 Printed books
     Ch. 61 Knitted apparel    Ch. 62 Woven apparel
     Ch. 63 Made-up textiles   Ch. 64 Footwear
     Ch. 69 Ceramics           Ch. 71 Jewellery / precious metals
     Ch. 73 Iron/steel items   Ch. 84 Machinery
     Ch. 85 Electrical / electronics
     Ch. 87 Vehicles           Ch. 90 Optical/medical instruments
     Ch. 94 Furniture / lighting
     Ch. 95 Toys / sports      Ch. 96 Misc. manufactured
5. When in doubt between a specific sub-heading and a generic one, prefer
   the generic (4-digit) with lower confidence rather than guessing at 8-digit.
6. If the product clearly looks like a service (not goods), return hsn_code
   "9999" with confidence <= 0.4 and flag in reasoning.

OUTPUT SCHEMA (JSON, no markdown, no commentary):
{
  "hsn_code": "string 4-8 digits",
  "confidence": 0.0-1.0,
  "reasoning": "one-sentence CBIC chapter justification",
  "suggested_gst_rate": 0|3|5|12|18|28,
  "alternatives": [{"hsn": "string", "confidence": 0.0-1.0}]
}
"""


# ─── Helpers ─────────────────────────────────────────────────────────

def _sku_cache_key(tenant, product) -> str:
    """
    Cache key is (tenant_id, sha1(sku|name|category_hash|description_hash)).
    We include name/description/category in the hash so editing a product
    invalidates the cached classification.
    """
    tenant_id = getattr(tenant, 'id', 'global')
    sku = getattr(product, 'sku', '') or ''
    name = getattr(product, 'name', '') or ''
    desc = getattr(product, 'description', '') or ''
    cat = getattr(getattr(product, 'category', None), 'name', '') or ''
    payload = f"{sku}|{name}|{cat}|{desc}".encode('utf-8', errors='ignore')
    digest = hashlib.sha1(payload).hexdigest()[:16]  # noqa: S324 — non-crypto cache key
    return f"hsn:{tenant_id}:{digest}"


def _build_user_input(product) -> str:
    """Produce the redaction-safe product context block."""
    name = getattr(product, 'name', '') or ''
    desc = getattr(product, 'description', '') or ''
    sku = getattr(product, 'sku', '') or ''
    category = getattr(product, 'category', None)
    cat_name = getattr(category, 'name', '') or '(uncategorised)'
    brand = getattr(product, 'brand', '') or ''
    weight = getattr(product, 'weight', None)

    # Trim description to keep prompt compact (token budget).
    trimmed_desc = (desc or '').strip()
    if len(trimmed_desc) > 800:
        trimmed_desc = trimmed_desc[:800] + '...'

    return (
        f"SKU: {sku}\n"
        f"Product name: {name}\n"
        f"Category: {cat_name}\n"
        f"Brand: {brand or '(unbranded)'}\n"
        f"Weight (kg): {weight if weight is not None else 'n/a'}\n"
        f"Description:\n{trimmed_desc or '(no description)'}\n"
    )


def _validate_hsn(value: Any) -> Optional[str]:
    """Return a normalised HSN string or None if invalid."""
    if not isinstance(value, (str, int)):
        return None
    s = str(value).strip()
    # Accept `"61091000"` or `"6109.1000"` forms.
    if _HSN_REGEX.match(s):
        return s
    # Strip non-digit decorations and revalidate: `"HSN 6109"` → `"6109"`
    digits = re.sub(r'[^\d.]', '', s)
    if _HSN_REGEX.match(digits):
        return digits
    return None


def _clamp(value: Any, lo: float, hi: float, default: float) -> float:
    try:
        v = float(value)
    except (TypeError, ValueError):
        return default
    if v != v:  # NaN
        return default
    return max(lo, min(hi, v))


def _parse_output(payload: Any) -> Optional[HSNResult]:
    """
    Turn the Gemini JSON blob into an HSNResult. Returns None on any
    validation failure — the classifier will then fall back.
    """
    if not isinstance(payload, dict):
        return None

    hsn = _validate_hsn(payload.get('hsn_code'))
    if not hsn:
        logger.info('HSN AI response rejected — invalid hsn_code: %r', payload.get('hsn_code'))
        return None

    confidence = _clamp(payload.get('confidence'), 0.0, 1.0, default=0.0)
    reasoning = str(payload.get('reasoning') or '')[:1000]

    rate_raw = payload.get('suggested_gst_rate')
    try:
        rate: Optional[int] = int(rate_raw) if rate_raw is not None else None
    except (TypeError, ValueError):
        rate = None
    if rate is not None and rate not in _VALID_GST_RATES:
        rate = None

    alternatives = []
    for alt in payload.get('alternatives') or []:
        if not isinstance(alt, dict):
            continue
        alt_hsn = _validate_hsn(alt.get('hsn'))
        if not alt_hsn:
            continue
        alternatives.append({
            'hsn': alt_hsn,
            'confidence': _clamp(alt.get('confidence'), 0.0, 1.0, default=0.0),
        })
        if len(alternatives) >= 5:
            break

    return HSNResult(
        hsn=hsn,
        confidence=confidence,
        source='AI',
        reasoning=reasoning,
        suggested_gst_rate=rate,
        alternatives=alternatives,
    )


# ─── Public entry point ──────────────────────────────────────────────

def classify_hsn_via_ai(product, tenant=None) -> Optional[HSNResult]:
    """
    Gemini-backed HSN classifier. Returns an HSNResult on success, or None
    so the surrounding HSNClassifier can fall back to the FALLBACK tier.

    Never raises on failure — AI is advisory and must not break invoicing.
    """
    if product is None:
        return None

    from django.core.cache import cache

    from apps.nexus_core.ai_decisions.service import log_decision
    from apps.nexus_zeron.services.router import run_inference

    cache_key = _sku_cache_key(tenant, product)

    # ── Cache lookup ──
    try:
        cached = cache.get(cache_key)
    except Exception:
        cached = None
    if cached:
        try:
            result = _parse_output(cached)
            if result is not None:
                logger.debug('HSN cache hit for %s', cache_key)
                return result
        except Exception:
            logger.debug('HSN cache entry un-parseable, ignoring')

    user_input = _build_user_input(product)

    # Minimal, redaction-safe log payload — never store the raw description
    # verbatim; the router redacts user_input before sending to Gemini, but
    # AIDecisionLog stores the summary fields we control.
    input_payload = {
        'sku': getattr(product, 'sku', '') or '',
        'product_name': (getattr(product, 'name', '') or '')[:200],
        'category': getattr(getattr(product, 'category', None), 'name', '') or '',
        'cache_key': cache_key,
    }

    try:
        with log_decision(
            tenant,
            feature='hsn_classify',
            model='gemini-2.0-flash',
            input_payload=input_payload,
        ) as rec:
            inference = run_inference(
                task_type='hsn_classify',
                system_prompt=HSN_SYSTEM_PROMPT,
                user_input=user_input,
                provider_override='GEMINI',
                tenant=tenant,
            )

            if not inference.success:
                rec.mark_failed(inference.error or 'inference_failed')
                logger.warning(
                    'HSN classification inference failed for sku=%s: %s',
                    input_payload['sku'], inference.error,
                )
                return None

            result = _parse_output(inference.output)
            if result is None:
                rec.mark_failed('unparseable_output')
                return None

            rec.set_output(
                output={
                    'hsn_code': result.hsn,
                    'confidence': result.confidence,
                    'suggested_gst_rate': result.suggested_gst_rate,
                    'alternatives': result.alternatives,
                    'reasoning': result.reasoning,
                },
                confidence=result.confidence,
            )
    except Exception:
        # log_decision already persists a failed row; we just swallow so
        # the classifier can fall back cleanly.
        logger.exception('HSN classifier AI backend raised for sku=%s', input_payload.get('sku'))
        return None

    # ── Cache write ──
    try:
        cache.set(
            cache_key,
            {
                'hsn_code': result.hsn,
                'confidence': result.confidence,
                'reasoning': result.reasoning,
                'suggested_gst_rate': result.suggested_gst_rate,
                'alternatives': result.alternatives,
            },
            timeout=HSN_CACHE_TTL_SECONDS,
        )
    except Exception:
        logger.debug('HSN cache write failed for %s (non-fatal)', cache_key)

    return result
