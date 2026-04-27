import logging
from django.utils import timezone
from datetime import timedelta

from apps.nexus_logistics.models import Carrier, CarrierRoutingRule

logger = logging.getLogger(__name__)


def score_carrier(carrier: Carrier, order_data: dict, max_rate: int) -> float:
    """
    Weighted carrier score for a given shipment context.
    cost_score  (50%): lower cost relative to max available rate is better
    perf_score  (30%): 30-day delivery success rate from Shipment history
    speed_score (20%): inversely proportional to avg transit days (capped at 7)
    Returns a score in [0, 1] — higher is better.
    """
    declared_value = order_data.get('declared_value_paise', 0)
    is_cod = order_data.get('payment_method') == 'COD'
    weight_g = order_data.get('weight_g', 500)
    weight_units = max(1, (weight_g + 499) // 500)
    carrier_rate = carrier.base_rate_paise + carrier.weight_rate_per_500g_paise * weight_units
    if is_cod:
        carrier_rate += carrier.cod_charge_paise

    cost_score = 1.0 - (carrier_rate / max_rate) if max_rate > 0 else 0.5

    # Derive performance from last-30-days Shipment records
    perf_score = 0.8  # optimistic default when no history
    avg_transit_days = 3  # default assumption
    try:
        from apps.nexus_logistics.models import Shipment
        cutoff = timezone.now() - timedelta(days=30)
        qs = Shipment.objects.filter(
            carrier=carrier,
            created_at__gte=cutoff,
        )
        total = qs.count()
        if total >= 5:
            delivered = qs.filter(status='DELIVERED').count()
            perf_score = delivered / total
            # Average transit days from delivered shipments with timestamps
            from django.db.models import Avg, ExpressionWrapper, F, DurationField
            avg_result = qs.filter(
                status='DELIVERED',
                delivered_at__isnull=False,
            ).annotate(
                transit=ExpressionWrapper(
                    F('delivered_at') - F('created_at'),
                    output_field=DurationField(),
                )
            ).aggregate(avg_transit=Avg('transit'))
            if avg_result['avg_transit']:
                avg_transit_days = avg_result['avg_transit'].days
    except Exception:
        pass  # Fall back to defaults on any error

    speed_score = max(0.0, 1.0 - (avg_transit_days / 7.0))

    return 0.5 * cost_score + 0.3 * perf_score + 0.2 * speed_score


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
        force_carrier_code: str | None = None
    ) -> Carrier | None:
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

        # Last resort — score all active carriers and pick the best
        candidates = list(Carrier.objects.filter(tenant=tenant, is_active=True))
        if not candidates:
            logger.error(f"No active carriers found for tenant {tenant.id}")
            return None

        is_cod = order_data.get('payment_method') == 'COD'
        weight_g = order_data.get('weight_g', 500)
        weight_units = max(1, (weight_g + 499) // 500)
        max_rate = max(
            c.base_rate_paise + c.weight_rate_per_500g_paise * weight_units + (c.cod_charge_paise if is_cod else 0)
            for c in candidates
        ) or 1

        best = max(candidates, key=lambda c: score_carrier(c, order_data, max_rate))
        logger.info(f"Selected scored carrier {best.code} (weighted scoring)")
        return best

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
