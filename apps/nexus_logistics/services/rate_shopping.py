"""
Rate shopping engine — picks the cheapest viable carrier per order.

Takes all active carrier connections for the tenant, requests rate quotes
(prefers local rate_card lookup, falls back to live API), applies tenant rules,
and returns a ranked list.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from decimal import Decimal
from typing import List, Optional

from apps.nexus_logistics.adapters import (
    AbstractCarrierAdapter,
    RateQuote,
    ShipmentRequest,
)

logger = logging.getLogger(__name__)


@dataclass
class CarrierScore:
    quote: RateQuote
    score: int
    reliability_score: float = 0.0
    predicted_rto_rate: float = 0.0
    predicted_delivery_days: int = 0
    is_recommended: bool = False
    filtered_out_reason: Optional[str] = None


class RateShoppingEngine:
    """
    Orchestrates rate shopping across all connected carriers.
    Consumers (order fulfilment, UI) call .rank_carriers(request) and
    either auto-pick the top result or surface the ranked list to an operator.
    """

    def __init__(self, adapters: List[AbstractCarrierAdapter], tenant_rules: Optional[dict] = None):
        self.adapters = adapters
        self.tenant_rules = tenant_rules or {}

    def rank_carriers(self, request: ShipmentRequest) -> List[CarrierScore]:
        scores: List[CarrierScore] = []

        for adapter in self.adapters:
            # Fast-fail on COD requirement
            if request.cod_amount_paise > 0 and not adapter.supports_cod:
                scores.append(CarrierScore(
                    quote=RateQuote(
                        carrier_code=adapter.carrier_code,
                        service_type=request.service_type,
                        freight_paise=0, cod_charge_paise=0,
                        estimated_days=0, total_paise=0,
                    ),
                    score=10_000_000,
                    filtered_out_reason='Does not support COD',
                ))
                continue

            # Weight check
            if request.package_weight_grams > adapter.max_weight_grams:
                scores.append(CarrierScore(
                    quote=RateQuote(
                        carrier_code=adapter.carrier_code,
                        service_type=request.service_type,
                        freight_paise=0, cod_charge_paise=0,
                        estimated_days=0, total_paise=0,
                    ),
                    score=10_000_000,
                    filtered_out_reason=f'Exceeds {adapter.max_weight_grams}g limit',
                ))
                continue

            try:
                serviceability = adapter.check_serviceability(
                    pickup_pincode=request.pickup_address.pincode,
                    drop_pincode=request.drop_address.pincode,
                    weight_g=request.package_weight_grams,
                    cod=request.cod_amount_paise > 0,
                )
                if not serviceability.serviceable:
                    scores.append(CarrierScore(
                        quote=RateQuote(
                            carrier_code=adapter.carrier_code,
                            service_type=request.service_type,
                            freight_paise=0, cod_charge_paise=0,
                            estimated_days=0, total_paise=0,
                        ),
                        score=10_000_000,
                        filtered_out_reason=serviceability.reason or 'Not serviceable',
                    ))
                    continue

                quote = adapter.get_rate(request)
            except Exception as exc:
                logger.warning('Rate fetch failed for %s: %s', adapter.carrier_code, exc)
                continue

            # Scoring: lower = better
            weight_penalty = 100_00  # ₹100
            reliability_bonus = 50_00
            score = quote.total_paise

            # Late delivery penalty
            expected_sla = self.tenant_rules.get('expected_sla_days', 3)
            if quote.estimated_days > expected_sla:
                score += (quote.estimated_days - expected_sla) * weight_penalty

            scores.append(CarrierScore(
                quote=quote,
                score=score,
                predicted_delivery_days=quote.estimated_days,
            ))

        # Sort ascending by score; mark top one as recommended
        scores.sort(key=lambda s: (s.filtered_out_reason is not None, s.score))
        for s in scores:
            if s.filtered_out_reason is None:
                s.is_recommended = True
                break

        return scores

    def choose_best(self, request: ShipmentRequest) -> Optional[CarrierScore]:
        """Pick the single best carrier. None if no serviceable option exists."""
        ranked = self.rank_carriers(request)
        for s in ranked:
            if s.filtered_out_reason is None:
                return s
        return None
