"""
GSTRule resolver.

Given (tenant, hsn, transaction_type, as_of), returns the matching GSTRule
row. Resolution order:
  1. Tenant-specific override (tenant=tenant) beats platform default (tenant=None)
  2. HSN range match (hsn_range_start <= hsn <= hsn_range_end OR hsn_range_end blank)
  3. Effective-date window
  4. State-code tie-break if present
  5. Highest confidence wins
  6. Latest effective_from wins as final tie-break

Returns None if no rule matches — caller should fall back to legacy
`_get_tax_rate(tenant, hsn_code)` or reject the order.
"""
from __future__ import annotations

from datetime import date
from typing import Optional


def resolve_gst_rule(
    tenant,
    hsn: str,
    transaction_type: str,
    as_of: Optional[date] = None,
    state_code: Optional[str] = None,
):
    """
    Find the best GSTRule row. Lazy-imports to avoid circular imports at
    module load time.
    """
    from apps.nexus_finance.models import GSTRule
    from django.db.models import Q
    from django.utils import timezone

    if as_of is None:
        as_of = timezone.now().date()

    # Stringify enum value if caller passed TransactionType.*
    ttype = getattr(transaction_type, 'value', transaction_type)
    # New tax_engine enum has `INDIA_` prefix; GSTRule.transaction_type
    # uses shorter codes (INTRA_STATE_B2C, etc.). Strip 'INDIA_' for match.
    if isinstance(ttype, str) and ttype.startswith('INDIA_'):
        ttype = ttype[len('INDIA_'):]

    hsn = (hsn or '').strip()
    if not hsn:
        return None

    base = GSTRule.objects.filter(
        transaction_type=ttype,
        effective_from__lte=as_of,
    ).filter(
        Q(effective_until__isnull=True) | Q(effective_until__gte=as_of)
    ).filter(
        Q(hsn_range_start__lte=hsn) & (Q(hsn_range_end='') | Q(hsn_range_end__gte=hsn))
    )

    # Prefer tenant-specific rows over platform defaults (tenant__isnull=True)
    tenant_rows = list(
        base.filter(tenant=tenant).order_by('-confidence', '-effective_from')
    )
    if tenant_rows:
        return _best_match(tenant_rows, state_code)

    platform_rows = list(
        base.filter(tenant__isnull=True).order_by('-confidence', '-effective_from')
    )
    if platform_rows:
        return _best_match(platform_rows, state_code)

    return None


def _best_match(rows, state_code: Optional[str]):
    """State-code tie-break: exact state wins, else blank state, else first."""
    if not state_code:
        for r in rows:
            if not r.state_code:
                return r
        return rows[0]

    # Exact state first
    for r in rows:
        if r.state_code == state_code:
            return r
    # Then blank/global
    for r in rows:
        if not r.state_code:
            return r
    return rows[0]
