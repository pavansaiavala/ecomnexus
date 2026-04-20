"""
Pincode → State resolver for the Tax Engine v2.

Looks up the `Pincode` reference table and returns the ISO 3166-2:IN
state code (e.g. 'KA', 'MH', 'DL'). Used to fill in seller/buyer
state_code when only a pincode is present on the address.

Public API
----------
- `resolve_state(pincode)` — single-pin lookup, returns state_code or None
- `resolve_state_bulk(pincodes)` — batch lookup, returns {pincode: state_code}

Both helpers normalise input (strip whitespace, cast to str) and swallow
exceptions so they never break the tax-compute code path.
"""
from __future__ import annotations

import logging
import re
from typing import Iterable

logger = logging.getLogger(__name__)

_PIN_RE = re.compile(r'^\d{6}$')


def _normalise(pincode) -> str | None:
    if pincode is None:
        return None
    pin = str(pincode).strip()
    if not _PIN_RE.match(pin):
        return None
    return pin


def resolve_state(pincode) -> str | None:
    """Return the 2-char state_code for a given pincode, or None."""
    pin = _normalise(pincode)
    if pin is None:
        return None

    try:
        # Lazy import — avoid Django app loading during module import
        from apps.nexus_core.models import Pincode

        row = Pincode.objects.filter(pincode=pin, is_active=True).only('state_code').first()
        return row.state_code if row else None
    except Exception as exc:  # pragma: no cover — defensive
        logger.warning('pincode_resolver.resolve_state failed for %s: %s', pin, exc)
        return None


def resolve_state_bulk(pincodes: Iterable) -> dict:
    """
    Batch lookup. Returns {pincode: state_code} for every valid pincode
    that exists in the table. Invalid or missing pincodes are omitted.
    """
    normalised = {p for p in (_normalise(x) for x in pincodes) if p}
    if not normalised:
        return {}

    try:
        from apps.nexus_core.models import Pincode

        rows = Pincode.objects.filter(
            pincode__in=normalised, is_active=True
        ).values_list('pincode', 'state_code')
        return {pin: state for pin, state in rows}
    except Exception as exc:  # pragma: no cover — defensive
        logger.warning('pincode_resolver.resolve_state_bulk failed: %s', exc)
        return {}
