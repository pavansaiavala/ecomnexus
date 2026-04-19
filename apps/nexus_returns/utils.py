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

    Parameters
    ----------
    order : Order
        The original order (must have line_items pre-fetched or accessible).
    return_items : list[dict]
        Each entry must contain:
            - ``order_line_item_id``  (str | UUID) — PK of the OrderLineItem
            - ``quantity``            (int)         — number of units being returned

    Returns
    -------
    int
        Refund amount in paise (never negative, never exceeds total_paid_paise).

    Algorithm
    ---------
    For each returned line:
        line_refund = unit_price_paise * qty_returned
                    + proportional_tax  (tax_paise / ordered_qty * qty_returned)
                    + proportional_shipping

    Proportional shipping is distributed across all line items by their share of
    the order subtotal.  If the whole order is returned the full shipping is
    refunded.  This matches the common e-commerce convention of proportional
    cost allocation.

    Notes
    -----
    - This function is *pure*: it does not write to the database.
    - Call it before creating a Return record to pre-populate refund_amount_paise.
    - The shipping_paise used is ``order.shipping_paise`` *after* any coupon
      discounts have been applied (i.e. the field already stored on the order).
    """
    if not return_items:
        return 0

    # Build a lookup of line items by id (string key for flexibility)
    line_map = {
        str(li.id): li
        for li in order.line_items.filter(is_deleted=False)
    }

    order_subtotal = order.subtotal_paise or 0
    order_shipping = order.shipping_paise or 0

    total_refund = 0

    for entry in return_items:
        line_id = str(entry.get('order_line_item_id') or entry.get('order_line_item', ''))
        qty_returned = int(entry.get('quantity', 0))

        if not line_id or qty_returned <= 0:
            continue

        line = line_map.get(line_id)
        if line is None:
            # Unknown line item — skip rather than crash; caller should validate
            continue

        ordered_qty = line.quantity or 1  # guard against zero division

        # 1. Base price refund
        line_refund = line.unit_price_paise * qty_returned

        # 2. Proportional tax on this line
        if line.tax_paise and ordered_qty > 0:
            line_refund += int(line.tax_paise * qty_returned / ordered_qty)

        # 3. Proportional shipping (by share of subtotal)
        if order_subtotal > 0 and order_shipping > 0:
            line_subtotal = line.unit_price_paise * ordered_qty
            shipping_share = int(order_shipping * line_subtotal / order_subtotal)
            proportional_shipping = int(shipping_share * qty_returned / ordered_qty)
            line_refund += proportional_shipping

        total_refund += line_refund

    # Cap at total_paid − already_refunded
    max_refundable = (order.total_paid_paise or 0) - (order.total_refunded_paise or 0)
    if max_refundable < 0:
        max_refundable = 0

    return min(total_refund, max_refundable)
