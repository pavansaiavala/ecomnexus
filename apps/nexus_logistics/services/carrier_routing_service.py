"""
CarrierRoutingService — public interface called by nexus_orders.on_order_confirmed.
Wraps CarrierRouter (lower-level rule evaluation) with order-object-friendly API.
Creates the Shipment record after carrier selection.
"""
import logging
from django.db import transaction
logger = logging.getLogger(__name__)


class CarrierRoutingService:
    """
    Called from nexus_orders.on_order_confirmed via:
      from apps.nexus_logistics.services import CarrierRoutingService
      CarrierRoutingService.auto_assign(order)
    """

    @classmethod
    @transaction.atomic
    def auto_assign(cls, order) -> 'Shipment | None':
        """
        Select best carrier for order and create a Shipment record.
        Sets order.selected_carrier_code.
        Returns the created Shipment or None if no carrier found.
        """
        from apps.nexus_logistics.models import Shipment
        from apps.nexus_logistics.services.carrier_router import CarrierRouter

        # Build order_data dict for routing rules evaluation
        shipping = order.shipping_address or {}
        order_data = {
            'payment_method': order.payment_method,
            'weight_g': cls._estimate_weight(order),
            'pincode': shipping.get('pincode', ''),
            'declared_value_paise': order.grand_total_paise,
            'category': '',  # Phase 11 will enrich this
            'is_b2b': bool(getattr(order, 'b2b_account_id', None)),
        }

        # Force carrier if already set (e.g. via bulk_assign_carrier)
        force_code = order.selected_carrier_code or None
        carrier = CarrierRouter.select_carrier(order.tenant, order_data, force_carrier_code=force_code)

        if not carrier:
            logger.warning('No carrier found for order %s', order.order_number)
            return None

        # Set on order
        if not order.selected_carrier_code:
            order.selected_carrier_code = carrier.code
            order.save(update_fields=['selected_carrier_code', 'updated_at'])

        # Attempt real carrier API call for AWB
        awb = f'NXS-{str(__import__("uuid").uuid4())[:12].upper()}'  # Fallback placeholder
        label_url = ''
        try:
            from apps.nexus_marketplace.services.carrier_adapters import (
                ShiprocketAdapter, DelhiveryAdapter,
            )
            ADAPTERS = {
                'SHIPROCKET': ShiprocketAdapter,
                'DELHIVERY': DelhiveryAdapter,
            }
            adapter_cls = ADAPTERS.get(carrier.code.upper())
            if adapter_cls:
                result = adapter_cls.create_shipment(tenant=order.tenant, order=order, carrier=carrier)
                awb = result.get('awb') or awb
                label_url = result.get('label_url', '')
        except Exception as exc:
            logger.warning('Real AWB generation failed for %s (%s) — using placeholder: %s',
                           order.order_number, carrier.code, exc)

        shipment = Shipment.objects.create(
            tenant=order.tenant,
            order=order,
            carrier=carrier,
            awb=awb,
            shipment_type='FORWARD',
            status='CREATED',
            weight_declared_g=order_data['weight_g'],
            cod_charge_paise=carrier.cod_charge_paise if order.is_cod else 0,
            item_count=order.line_items.filter(is_deleted=False).count(),
            shipping_cost_estimated_paise=cls._estimate_cost(carrier, order_data['weight_g'], order.is_cod),
        )

        logger.info('Carrier %s assigned to order %s (shipment %s)',
                    carrier.code, order.order_number, shipment.id)
        return shipment

    @classmethod
    def _estimate_weight(cls, order) -> int:
        """Sum product weights from line items. Default 500g per item if weight unknown."""
        total_g = 0
        for item in order.line_items.filter(is_deleted=False):
            weight_kg = float(getattr(item.product, 'weight', None) or 0)
            total_g += int(weight_kg * 1000) * item.quantity or 500 * item.quantity
        return max(total_g, 100)

    @classmethod
    def _estimate_cost(cls, carrier, weight_g: int, is_cod: bool) -> int:
        """Quick cost estimate from carrier rate card (ZONE_A standard if no better match)."""
        try:
            from apps.nexus_logistics.models import RateCard
            rc = RateCard.objects.filter(
                tenant=carrier.tenant,
                carrier=carrier,
                is_active=True,
            ).order_by('base_rate_paise').first()
            if rc:
                return rc.calculate_cost(weight_g, is_cod)
        except Exception:
            pass
        return carrier.base_rate_paise + carrier.cod_charge_paise if is_cod else carrier.base_rate_paise
