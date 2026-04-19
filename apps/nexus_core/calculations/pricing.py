"""
Pricing calculator. Deterministic, paise-native, pure.
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP
from typing import Dict, List, Optional
from uuid import UUID


@dataclass(frozen=True)
class LineItem:
    line_id: str
    product_id: str
    quantity: int
    unit_price_paise: int
    compare_at_price_paise: Optional[int] = None
    tax_included_in_price: bool = False


@dataclass(frozen=True)
class DiscountInput:
    kind: str                                   # 'PERCENT' | 'FIXED' | 'FREE_SHIPPING'
    value_paise_or_percent: int                 # FIXED: paise. PERCENT: 0-100 integer (percent).
    applies_to: str                             # 'ORDER' | 'LINE_ITEM' | 'SHIPPING'
    line_ids: Optional[List[str]] = None
    max_discount_paise: Optional[int] = None


@dataclass(frozen=True)
class PricingResult:
    line_subtotals_paise: Dict[str, int]
    line_discounts_paise: Dict[str, int]
    line_taxable_paise: Dict[str, int]
    order_subtotal_paise: int
    order_discount_paise: int
    shipping_paise: int
    shipping_discount_paise: int
    tax_paise: int
    grand_total_paise: int
    rounding_adjustment_paise: int


def compute_line_subtotal(line: LineItem) -> int:
    if line.quantity < 0:
        raise ValueError(f'Line {line.line_id} has negative quantity')
    if line.unit_price_paise < 0:
        raise ValueError(f'Line {line.line_id} has negative unit price')
    return line.unit_price_paise * line.quantity


def apply_order_discount(lines: List[LineItem], discount: DiscountInput) -> Dict[str, int]:
    """
    Distribute an order-level discount across lines proportionally by line subtotal.
    Returns {line_id: discount_paise}. Sum of values == computed total discount.
    """
    if discount.applies_to != 'ORDER':
        raise ValueError(f"Expected ORDER-level discount, got {discount.applies_to}")

    line_subtotals = {l.line_id: compute_line_subtotal(l) for l in lines}
    total = sum(line_subtotals.values())

    if total == 0:
        return {lid: 0 for lid in line_subtotals}

    if discount.kind == 'PERCENT':
        pct = Decimal(discount.value_paise_or_percent)
        total_discount = int((Decimal(total) * pct / 100).quantize(Decimal('1'), ROUND_HALF_UP))
    elif discount.kind == 'FIXED':
        total_discount = min(discount.value_paise_or_percent, total)
    else:
        raise ValueError(f'Unsupported discount kind: {discount.kind}')

    if discount.max_discount_paise is not None:
        total_discount = min(total_discount, discount.max_discount_paise)

    distributed = 0
    result: Dict[str, int] = {}
    ordered_lines = sorted(line_subtotals.items(), key=lambda kv: (-kv[1], kv[0]))
    for lid, subtotal in ordered_lines:
        share = int(total_discount * subtotal / total)
        result[lid] = share
        distributed += share

    residual = total_discount - distributed
    if residual != 0 and ordered_lines:
        highest_id = ordered_lines[0][0]
        result[highest_id] += residual

    return result


def apply_line_discount(
    lines: List[LineItem],
    discount: DiscountInput,
) -> Dict[str, int]:
    """
    Discount scoped to specific line IDs. For PERCENT, applies independently to each line.
    For FIXED, splits the flat amount across the targeted lines proportionally.
    """
    if discount.applies_to != 'LINE_ITEM':
        raise ValueError(f"Expected LINE_ITEM discount, got {discount.applies_to}")

    targets = set(discount.line_ids or [])
    result: Dict[str, int] = {l.line_id: 0 for l in lines}

    targeted_lines = [l for l in lines if l.line_id in targets]
    if not targeted_lines:
        return result

    if discount.kind == 'PERCENT':
        pct = Decimal(discount.value_paise_or_percent)
        for l in targeted_lines:
            subtotal = compute_line_subtotal(l)
            d = int((Decimal(subtotal) * pct / 100).quantize(Decimal('1'), ROUND_HALF_UP))
            if discount.max_discount_paise is not None:
                d = min(d, discount.max_discount_paise)
            result[l.line_id] = d
        return result

    if discount.kind == 'FIXED':
        sub_total = sum(compute_line_subtotal(l) for l in targeted_lines)
        total_disc = min(discount.value_paise_or_percent, sub_total)
        distributed = 0
        ordered = sorted(targeted_lines, key=lambda l: (-compute_line_subtotal(l), l.line_id))
        for l in ordered:
            share = int(total_disc * compute_line_subtotal(l) / sub_total) if sub_total else 0
            result[l.line_id] = share
            distributed += share
        residual = total_disc - distributed
        if residual and ordered:
            result[ordered[0].line_id] += residual
        return result

    raise ValueError(f'Unsupported discount kind: {discount.kind}')


def compute_order(
    lines: List[LineItem],
    discounts: List[DiscountInput],
    shipping_paise: int = 0,
    tax_paise: int = 0,
) -> PricingResult:
    """Master pricing function. Deterministic. Round-trippable via replay."""
    line_subtotals = {l.line_id: compute_line_subtotal(l) for l in lines}
    line_discounts: Dict[str, int] = {lid: 0 for lid in line_subtotals}
    shipping_discount = 0

    for d in discounts:
        if d.applies_to == 'ORDER':
            for lid, amount in apply_order_discount(lines, d).items():
                line_discounts[lid] = line_discounts.get(lid, 0) + amount
        elif d.applies_to == 'LINE_ITEM':
            for lid, amount in apply_line_discount(lines, d).items():
                line_discounts[lid] = line_discounts.get(lid, 0) + amount
        elif d.applies_to == 'SHIPPING':
            if d.kind == 'FREE_SHIPPING':
                shipping_discount += shipping_paise
            elif d.kind == 'PERCENT':
                pct = Decimal(d.value_paise_or_percent)
                shipping_discount += int(
                    (Decimal(shipping_paise) * pct / 100).quantize(Decimal('1'), ROUND_HALF_UP)
                )
            elif d.kind == 'FIXED':
                shipping_discount += min(d.value_paise_or_percent, shipping_paise)

    shipping_discount = min(shipping_discount, shipping_paise)

    line_taxable = {
        lid: line_subtotals[lid] - line_discounts.get(lid, 0) for lid in line_subtotals
    }

    order_subtotal = sum(line_subtotals.values())
    order_discount = sum(line_discounts.values())
    grand_total = order_subtotal - order_discount + (shipping_paise - shipping_discount) + tax_paise

    return PricingResult(
        line_subtotals_paise=line_subtotals,
        line_discounts_paise=line_discounts,
        line_taxable_paise=line_taxable,
        order_subtotal_paise=order_subtotal,
        order_discount_paise=order_discount,
        shipping_paise=shipping_paise,
        shipping_discount_paise=shipping_discount,
        tax_paise=tax_paise,
        grand_total_paise=grand_total,
        rounding_adjustment_paise=0,
    )
