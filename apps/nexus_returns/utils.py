"""
nexus_returns.utils
===================

Pure helper functions for return/refund calculations.
No Django ORM side-effects — safe to call from serializers, services, and tests.

Closes: FIN-082 (partial refund bugs)
"""
from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from apps.nexus_orders.models import Order


def calculate_refund_amount(order: "Order", return_items: list[dict]) -> int:
    """
    Compute the refund owed for a partial return.

    Delegates to the pure-function calculation engine
    (`apps.nexus_core.calculations.refund.compute_partial_refund`). This
    ensures refund math is unit-tested independently of Django ORM and
    shared across services. The capping (max_refundable) and shipping
    proportional logic stay here since they need the Order aggregate.

    Returns
    -------
    int
        Refund amount in paise (never negative, never exceeds
        total_paid_paise − total_refunded_paise).
    """
    if not return_items:
        return 0

    from apps.nexus_core.calculations.refund import (
        RefundInput, RefundableLine, compute_partial_refund,
    )

    lines = list(order.line_items.filter(is_deleted=False))

    # Build pure RefundableLine list + return_qty_by_line map
    pure_lines = []
    return_qty_by_line: dict[str, int] = {}
    for li in lines:
        pure_lines.append(RefundableLine(
            line_id=str(li.id),
            ordered_qty=int(li.quantity or 0),
            unit_price_paise=int(li.unit_price_paise or 0),
            line_discount_paise=int(getattr(li, 'line_discount_paise', 0) or 0),
            line_tax_paise=int(li.tax_paise or 0),
        ))

    for entry in return_items:
        lid = str(entry.get('order_line_item_id') or entry.get('order_line_item', ''))
        qty = int(entry.get('quantity', 0) or 0)
        if lid and qty > 0:
            return_qty_by_line[lid] = return_qty_by_line.get(lid, 0) + qty

    if not return_qty_by_line:
        return 0

    # If all lines are fully returned, also return shipping
    all_full = all(
        return_qty_by_line.get(pl.line_id, 0) >= pl.ordered_qty and pl.ordered_qty > 0
        for pl in pure_lines
    )

    try:
        breakdown = compute_partial_refund(RefundInput(
            lines=pure_lines,
            shipping_paise=int(order.shipping_paise or 0),
            return_qty_by_line=return_qty_by_line,
            return_shipping=all_full,
        ))
        total_refund = int(breakdown.total_refund_paise)
    except Exception:
        # If the pure function trips a validation (e.g., return qty >
        # ordered qty), fall back to 0 to let the caller surface a
        # ValidationError rather than propagating a ValueError.
        return 0

    max_refundable = (order.total_paid_paise or 0) - (order.total_refunded_paise or 0)
    if max_refundable < 0:
        max_refundable = 0

    return min(total_refund, max_refundable)
