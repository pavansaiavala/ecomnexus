"""
Shipping rate calc — called by the Shopify Carrier Service and its
analogues. Delegates to nexus_logistics.services.rate_shopping.

The spec says we stub out the actual carrier adapters at this layer —
real deployments inject adapters via tenant config. If no adapters are
wired, we fall back to a single heuristic quote so the bridge still
gets a non-empty list and the storefront checkout doesn't break.
"""
from __future__ import annotations

import datetime
import logging

from rest_framework import status
from rest_framework.response import Response

from ._base import BridgeApiThrottle, BridgeAuthedAPIView

logger = logging.getLogger('nexus.bridges.shipping')


class BridgeShippingCalculateView(BridgeAuthedAPIView):
    bridge_event_type = 'SHIPPING_CALC'
    throttle_classes = [BridgeApiThrottle]
    throttle_scope = 'bridge_api'

    def post(self, request):
        data = request.data or {}
        pickup = (data.get('pickup_pincode') or '').strip()
        drop = (data.get('drop_pincode') or '').strip()
        try:
            weight_grams = int(data.get('weight_grams') or 0)
        except (TypeError, ValueError):
            weight_grams = 0
        try:
            value_paise = int(data.get('value_paise') or 0)
        except (TypeError, ValueError):
            value_paise = 0
        cod_required = bool(data.get('cod_required'))

        if not pickup or not drop or weight_grams <= 0:
            return self._err(
                'pickup_pincode, drop_pincode and weight_grams are required',
            )

        rates = self._calculate_rates(
            pickup=pickup, drop=drop,
            weight_grams=weight_grams,
            value_paise=value_paise,
            cod_required=cod_required,
            tenant=request.bridge_installation.tenant,
        )
        return Response({'rates': rates}, status=status.HTTP_200_OK)

    # ── helpers ────────────────────────────────────────────────

    @staticmethod
    def _calculate_rates(pickup, drop, weight_grams,
                         value_paise, cod_required, tenant) -> list:
        """
        Try the RateShoppingEngine with whatever adapters are loaded.
        Fall back to a deterministic heuristic quote if nothing ranks.
        """
        try:
            from apps.nexus_logistics.services.rate_shopping import RateShoppingEngine
            from apps.nexus_logistics.adapters import (
                Address, Dimensions, ShipmentRequest,
            )

            # Attempt to load adapters from tenant — production wires
            # these via settings/registry. If missing, skip.
            adapters: list = []
            # Placeholder: a real deployment would pull from
            # nexus_logistics.services.carrier_registry.get_adapters(tenant)
            engine = RateShoppingEngine(
                adapters=adapters,
                tenant_rules={'expected_sla_days': 3},
            )
            pickup_addr = Address(line1='', city='', state='', pincode=pickup)
            drop_addr = Address(line1='', city='', state='', pincode=drop)
            request = ShipmentRequest(
                order_id='', tenant_id=str(getattr(tenant, 'id', '')),
                pickup_address=pickup_addr,
                drop_address=drop_addr,
                package_weight_grams=weight_grams,
                package_dimensions_cm=Dimensions(length_cm=10, width_cm=10, height_cm=10),
                declared_value_paise=value_paise,
                cod_amount_paise=value_paise if cod_required else 0,
                service_type='SURFACE',
                items=[],
                reference_number='',
            )
            scored = engine.rank_carriers(request)
            out = []
            for s in scored:
                if s.filtered_out_reason:
                    continue
                eta_days = max(1, int(s.quote.estimated_days or 3))
                min_eta = (datetime.datetime.utcnow()
                           + datetime.timedelta(days=eta_days - 1)).isoformat()
                max_eta = (datetime.datetime.utcnow()
                           + datetime.timedelta(days=eta_days + 1)).isoformat()
                out.append({
                    'carrier': s.quote.carrier_code,
                    'service_type': s.quote.service_type,
                    'display_name': f'{s.quote.carrier_code} {s.quote.service_type}',
                    'amount_paise': s.quote.total_paise,
                    'estimated_days': eta_days,
                    'min_eta_iso': min_eta,
                    'max_eta_iso': max_eta,
                })
            if out:
                return out
        except Exception:
            logger.exception('RateShoppingEngine call failed — falling back to heuristic')

        # Heuristic fallback: weight-based flat rate + COD fee.
        base = max(4900, int(weight_grams * 0.5))  # paise per gram floor
        cod_fee = 2000 if cod_required else 0
        eta_days = 4 if pickup[:3] != drop[:3] else 2
        now = datetime.datetime.utcnow()
        return [{
            'carrier': 'NEXUS_DEFAULT',
            'service_type': 'SURFACE',
            'display_name': 'Nexus Standard (3–5 days)',
            'amount_paise': base + cod_fee,
            'estimated_days': eta_days,
            'min_eta_iso': (now + datetime.timedelta(days=eta_days - 1)).isoformat(),
            'max_eta_iso': (now + datetime.timedelta(days=eta_days + 2)).isoformat(),
        }]
