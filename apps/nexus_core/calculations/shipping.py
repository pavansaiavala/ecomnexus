"""
Shipping freight calculator. Pure function over weight + zone + rate card.
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP
from typing import Optional


@dataclass(frozen=True)
class RateSlab:
    max_weight_g: int
    base_charge_paise: int
    additional_per_kg_paise: int
    cod_charge_paise: int = 0
    cod_percent: Decimal = Decimal('0')
    fuel_surcharge_percent: Decimal = Decimal('0')


@dataclass(frozen=True)
class FreightQuote:
    freight_paise: int
    cod_charge_paise: int
    fuel_surcharge_paise: int
    total_paise: int


def compute_freight(
    weight_g: int,
    cod_amount_paise: int,
    slab: RateSlab,
) -> FreightQuote:
    """
    Compute total shipping cost given weight, COD amount, and rate slab.
    Rule: base for the slab + per-kg overage above slab.max_weight + COD (max of flat / percent) + fuel %.
    """
    if weight_g <= 0:
        raise ValueError('weight_g must be positive')

    base = slab.base_charge_paise

    overage_g = max(0, weight_g - slab.max_weight_g)
    overage_kg = Decimal(overage_g) / 1000
    overage_charge = int(
        (overage_kg * slab.additional_per_kg_paise).quantize(Decimal('1'), ROUND_HALF_UP)
    )

    freight = base + overage_charge

    cod_flat = slab.cod_charge_paise if cod_amount_paise > 0 else 0
    cod_pct_amount = int(
        (Decimal(cod_amount_paise) * slab.cod_percent / 100).quantize(Decimal('1'), ROUND_HALF_UP)
    ) if cod_amount_paise > 0 else 0
    cod = max(cod_flat, cod_pct_amount)

    fuel_surcharge = int(
        (Decimal(freight) * slab.fuel_surcharge_percent / 100).quantize(Decimal('1'), ROUND_HALF_UP)
    )

    total = freight + cod + fuel_surcharge
    return FreightQuote(
        freight_paise=freight,
        cod_charge_paise=cod,
        fuel_surcharge_paise=fuel_surcharge,
        total_paise=total,
    )
