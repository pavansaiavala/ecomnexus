import logging
from typing import Optional

from apps.nexus_core.models import TenantSettings
from apps.nexus_logistics.models import Carrier, CarrierRoutingRule

logger = logging.getLogger(__name__)


class CarrierRouter:
    """
    Routes orders to appropriate carriers based on routing rules.
    Evaluates rules in priority order; first match wins.
    """

    @classmethod
    def select_carrier(
        cls,
        tenant,
        order_data: dict,
        force_carrier_code: Optional[str] = None
    ) -> Optional[Carrier]:
        """
        Select best carrier for an order.

        Args:
            tenant: The tenant
            order_data: Dict with order attributes:
                - payment_method: 'COD' or 'PREPAID'
                - weight_g: Package weight in grams
                - pincode: Delivery pincode
                - declared_value_paise: Order value
                - category: Product category
                - is_b2b: Boolean
            force_carrier_code: If provided, use this carrier regardless of rules

        Returns:
            Carrier instance or None if no suitable carrier found
        """
        # Check for forced carrier
        if force_carrier_code:
            try:
                return Carrier.objects.get(
                    tenant=tenant,
                    code=force_carrier_code,
                    is_active=True
                )
            except Carrier.DoesNotExist:
                logger.warning(f"Forced carrier {force_carrier_code} not found")

        # Get all active routing rules for tenant
        rules = CarrierRoutingRule.objects.filter(
            tenant=tenant,
            is_active=True
        ).select_related('carrier').order_by('priority', 'created_at')

        # Evaluate each rule
        for rule in rules:
            if rule.evaluate(order_data):
                carrier = rule.carrier
                if carrier.is_active:
                    logger.info(
                        f"Selected carrier {carrier.code} via rule '{rule.name}'"
                    )
                    return carrier

                # Carrier inactive, continue to next rule
                logger.warning(
                    f"Rule '{rule.name}' matched but carrier {carrier.code} is inactive"
                )

        # No rules matched - fall back to default carrier
        try:
            default_carrier = Carrier.objects.get(
                tenant=tenant,
                is_default=True,
                is_active=True
            )
            logger.info(f"Selected default carrier {default_carrier.code}")
            return default_carrier
        except Carrier.DoesNotExist:
            pass

        # Last resort - any active carrier
        carrier = Carrier.objects.filter(
            tenant=tenant,
            is_active=True
        ).first()

        if carrier:
            logger.info(f"Selected fallback carrier {carrier.code}")
        else:
            logger.error(f"No active carriers found for tenant {tenant.id}")

        return carrier

    @classmethod
    def check_serviceability(
        cls,
        tenant,
        pincode: str,
        cod: bool = False
    ) -> list:
        """
        Check which carriers service a pincode.
        Returns list of dicts with carrier info.
        """
        carriers = Carrier.objects.filter(
            tenant=tenant,
            is_active=True
        )

        results = []
        for carrier in carriers:
            # Check pincode restrictions
            if pincode in carrier.unserviceable_pincodes:
                continue

            if carrier.serviceable_pincodes and pincode not in carrier.serviceable_pincodes:
                continue

            # Check COD support
            if cod and not carrier.supports_cod:
                continue

            results.append({
                'carrier_id': str(carrier.id),
                'carrier_code': carrier.code,
                'carrier_name': carrier.display_name or carrier.name,
                'estimated_delivery_days': 3,  # Default, could be carrier-specific
            })

        return results

    @classmethod
    def estimate_shipping_cost(
        cls,
        carrier: Carrier,
        weight_g: int,
        cod: bool = False
    ) -> dict:
        """
        Estimate shipping cost for a carrier.
        """
        weight_500g_units = max(1, (weight_g + 499) // 500)

        base_rate = carrier.base_rate_paise
        weight_rate = carrier.weight_rate_per_500g_paise * weight_500g_units
        cod_charge = carrier.cod_charge_paise if cod else 0

        total = base_rate + weight_rate + cod_charge

        return {
            'base_rate_paise': base_rate,
            'weight_rate_paise': weight_rate,
            'cod_charge_paise': cod_charge,
            'total_paise': total,
            'total_rupees': total / 100,
        }
