"""
Money utilities. Paise-native. Never mix floats with money.
"""
from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP


def to_paise(rupees: Decimal | int | float | str) -> int:
    """Convert a rupee value to paise (integer)."""
    if isinstance(rupees, int):
        return rupees * 100
    d = Decimal(str(rupees))
    return int((d * 100).quantize(Decimal('1'), ROUND_HALF_UP))


def to_rupees(paise: int) -> Decimal:
    """Convert paise to a Decimal rupee value (2 decimals)."""
    return (Decimal(paise) / 100).quantize(Decimal('0.01'), ROUND_HALF_UP)


def round_half_up(value: Decimal) -> int:
    """Round to nearest integer using banker-unsafe ROUND_HALF_UP."""
    return int(Decimal(value).quantize(Decimal('1'), ROUND_HALF_UP))


def round_rupee_paise(paise: int) -> int:
    """Round paise to the nearest whole rupee. Useful for invoice totals."""
    rupees = Decimal(paise) / 100
    whole = rupees.quantize(Decimal('1'), ROUND_HALF_UP)
    return int(whole * 100)


def format_paise(paise: int, currency_symbol: str = '₹') -> str:
    """For display only. Never use the result for math."""
    rupees = to_rupees(paise)
    return f"{currency_symbol}{rupees:,.2f}"
