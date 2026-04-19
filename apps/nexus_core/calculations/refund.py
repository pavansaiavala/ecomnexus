"""
Proportional refund calculator. Given a partial return, compute the refund
amount that fairly allocates shipping/tax/discount back to the returned lines.
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP
from typing import Dict, List


@dataclass(frozen=True)
class RefundableLine:
    line_id: str
    ordered_qty: int
    unit_price_paise: int
    line_discount_paise: int
    line_tax_paise: int


@dataclass(frozen=True)
class RefundInput:
    lines: List[RefundableLine]
    shipping_paise: int
    return_qty_by_line: Dict[str, int]
    return_shipping: bool = False


@dataclass(frozen=True)
class RefundBreakdown:
    line_refunds_paise: Dict[str, int]
    shipping_refund_paise: int
    tax_refund_paise: int
    total_refund_paise: int


def compute_partial_refund(inp: RefundInput) -> RefundBreakdown:
    """
    For each line, refund:
      pro-rata (unit_price - line_discount/qty + line_tax/qty) × returned_qty
    Shipping refunded only if return_shipping=True AND all lines are returned in full.
    """
    line_refunds: Dict[str, int] = {}
    tax_refund = 0

    all_lines_full = True
    for line in inp.lines:
        returned = int(inp.return_qty_by_line.get(line.line_id, 0))
        if returned < 0:
            raise ValueError(f'Negative return qty for line {line.line_id}')
        if returned > line.ordered_qty:
            raise ValueError(
                f'Cannot return {returned} of line {line.line_id} — only {line.ordered_qty} ordered'
            )

        if returned < line.ordered_qty:
            all_lines_full = False

        if returned == 0 or line.ordered_qty == 0:
            line_refunds[line.line_id] = 0
            continue

        # Per-unit net = unit_price - (discount allocated per unit) + 0 (tax refunded separately)
        per_unit_discount = int(
            (Decimal(line.line_discount_paise) / line.ordered_qty).quantize(Decimal('1'), ROUND_HALF_UP)
        )
        per_unit_net = line.unit_price_paise - per_unit_discount
        line_refund = per_unit_net * returned
        line_refunds[line.line_id] = line_refund

        per_unit_tax = int(
            (Decimal(line.line_tax_paise) / line.ordered_qty).quantize(Decimal('1'), ROUND_HALF_UP)
        )
        tax_refund += per_unit_tax * returned

    shipping_refund = inp.shipping_paise if (inp.return_shipping and all_lines_full) else 0

    total = sum(line_refunds.values()) + tax_refund + shipping_refund
    return RefundBreakdown(
        line_refunds_paise=line_refunds,
        shipping_refund_paise=shipping_refund,
        tax_refund_paise=tax_refund,
        total_refund_paise=total,
    )
