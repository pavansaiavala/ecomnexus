"""
SmartSlottingEngine — intelligent bin assignment using velocity and ABC analysis.

Phase 6 — Dynamic Slotting:
1. Analyze 30-day order history: order frequency per SKU.
2. Classify SKUs: A (high velocity, fast-moving), B (medium), C (low velocity).
3. Assign to zones: A→PACK-ADJACENT, B→STORAGE, C→DEEP-STORAGE.
4. Optimize packing distance and pick efficiency.

Called opportunistically when stock moves or during cycle count post-analysis.
"""

import logging

logger = logging.getLogger(__name__)


class SmartSlottingEngine:

    # Velocity thresholds (orders per 30 days)
    VELOCITY_A_MIN = 10    # >= 10 orders/month → A (fast-moving)
    VELOCITY_B_MIN = 3     # >= 3 orders/month → B (medium)
    # < 3 → C (slow-moving)

    @classmethod
    def analyze_sku_velocity(cls, tenant, sku: str, days: int = 30) -> dict:
        """
        Analyze 30-day velocity for a SKU.
        Returns {sku, classification, order_count, avg_daily_orders, zone_recommendation}.
        """
        from django.utils import timezone
        from datetime import timedelta
        from apps.nexus_orders.models import OrderLineItem

        cutoff = timezone.now() - timedelta(days=days)
        order_count = OrderLineItem.objects.filter(
            tenant=tenant,
            sku=sku,
            order__created_at__gte=cutoff,
            is_deleted=False,
        ).count()

        avg_daily = order_count / days if days > 0 else 0
        classification = cls._classify_sku(order_count, days)
        zone_rec = cls._recommend_zone(classification)

        return {
            'sku': sku,
            'classification': classification,
            'order_count': order_count,
            'avg_daily_orders': round(avg_daily, 2),
            'zone_recommendation': zone_rec,
        }

    @classmethod
    def _classify_sku(cls, order_count: int, days: int = 30) -> str:
        """
        ABC classification based on velocity.
        A = high velocity, B = medium, C = low.
        """
        monthly_orders = (order_count / days * 30) if days > 0 else 0
        if monthly_orders >= cls.VELOCITY_A_MIN:
            return 'A'
        elif monthly_orders >= cls.VELOCITY_B_MIN:
            return 'B'
        return 'C'

    @classmethod
    def _recommend_zone(cls, classification: str) -> str:
        """
        Zone recommendation by ABC classification.
        A: fast-picking zone (near PACK station)
        B: standard storage
        C: deep/overflow storage
        """
        if classification == 'A':
            return 'PACK'      # Adjacent to packing station
        elif classification == 'B':
            return 'STORAGE'   # Standard shelving
        return 'STORAGE'       # Deep storage reserved for C-class

    @classmethod
    def suggest_bin_for_sku(cls, tenant, warehouse_id: str, sku: str) -> dict | None:
        """
        Suggest optimal bin for a SKU in a warehouse.
        Prefers bins in recommended zone with available capacity.
        Returns {bin_code, zone_name, available_capacity}.
        """
        from apps.nexus_wms.models import Warehouse, WarehouseZone, BinLocation

        # Get warehouse
        try:
            warehouse = Warehouse.objects.get(tenant=tenant, id=warehouse_id)
        except Warehouse.DoesNotExist:
            logger.warning('Warehouse %s not found for tenant %s', warehouse_id, tenant.id)
            return None

        # Analyze velocity to get zone recommendation
        velocity_data = cls.analyze_sku_velocity(tenant, sku)
        zone_rec = velocity_data['zone_recommendation']

        # Find bins in recommended zone with available capacity
        zones = WarehouseZone.objects.filter(
            tenant=tenant,
            warehouse=warehouse.code,
            zone_type=zone_rec,
            is_active=True,
        )
        if not zones.exists():
            logger.warning(
                'No %s zone found for SKU %s in warehouse %s',
                zone_rec, sku, warehouse_id,
            )
            return None

        best_bin = BinLocation.objects.filter(
            tenant=tenant,
            zone__in=zones,
        ).filter(
            max_capacity_units__gt=0,
        ).order_by('current_sku_count').first()

        if not best_bin:
            return None

        return {
            'bin_code': best_bin.code,
            'zone_name': best_bin.zone.name,
            'available_capacity': best_bin.max_capacity_units - best_bin.current_sku_count,
        }
