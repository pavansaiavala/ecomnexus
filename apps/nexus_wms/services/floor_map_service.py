"""
FloorMapService — warehouse floor visualization and routing.

Phase 6 — Floor Mapping:
1. Build JSON floor layout from WarehouseZone and BinLocation data.
2. Compute optimal pick routes using zone order and bin proximity.
3. Generate pick list ordered for minimal travel.

Supports multi-zone wave picks with route optimization.
"""

import logging

logger = logging.getLogger(__name__)


class FloorMapService:

    @classmethod
    def build_floor_layout(cls, tenant, warehouse_id: str) -> dict:
        """
        Build warehouse floor layout as nested zone → bins.
        Returns {zones: [{name, type, bins: [{code, row, shelf, pos}]}]}.
        """
        from apps.nexus_wms.models import Warehouse, WarehouseZone, BinLocation

        try:
            warehouse = Warehouse.objects.get(tenant=tenant, id=warehouse_id)
        except Warehouse.DoesNotExist:
            logger.warning('Warehouse %s not found', warehouse_id)
            return {'zones': []}

        zones = WarehouseZone.objects.filter(
            tenant=tenant,
            warehouse=warehouse.code,
            is_active=True,
        ).order_by('zone_type')

        layout = {'zones': []}
        for zone in zones:
            bins = BinLocation.objects.filter(
                tenant=tenant,
                zone=zone,
            ).order_by('row', 'shelf', 'position')

            zone_dict = {
                'name': zone.name,
                'type': zone.zone_type,
                'temperature_controlled': zone.temperature_controlled,
                'bins': [
                    {
                        'code': b.code,
                        'row': b.row,
                        'shelf': b.shelf,
                        'position': b.position,
                        'capacity': b.max_capacity_units,
                    }
                    for b in bins
                ],
            }
            layout['zones'].append(zone_dict)

        return layout

    @classmethod
    def optimize_pick_route(cls, tenant, warehouse_id: str, pick_list: list) -> list:
        """
        Optimize pick sequence by zone and bin position.
        Input: [{sku, bin_code, qty_required}, ...]
        Output: [{sku, bin_code, qty_required, zone_name, row, shelf, position, sequence}]
        """
        from apps.nexus_wms.models import BinLocation

        # Enrich pick_list with zone/position info
        enriched = []
        for item in pick_list:
            try:
                bin_loc = BinLocation.objects.get(
                    tenant=tenant,
                    code=item['bin_code'],
                )
                enriched.append({
                    'sku': item['sku'],
                    'bin_code': item['bin_code'],
                    'qty_required': item['qty_required'],
                    'zone_name': bin_loc.zone.name,
                    'zone_type': bin_loc.zone.zone_type,
                    'row': bin_loc.row,
                    'shelf': bin_loc.shelf,
                    'position': bin_loc.position,
                })
            except BinLocation.DoesNotExist:
                logger.warning('BinLocation %s not found for tenant %s', item['bin_code'], tenant.id)
                continue

        # Sort by zone type (RECEIVE → STORAGE → PACK → DISPATCH)
        # then by row/shelf/position for optimal picking path
        zone_order = {'RECEIVE': 0, 'STORAGE': 1, 'PACK': 2, 'DISPATCH': 3, 'RETURN': 4}
        enriched.sort(key=lambda x: (
            zone_order.get(x['zone_type'], 99),
            x['row'],
            x['shelf'],
            x['position'],
        ))

        # Assign sequence numbers
        for idx, item in enumerate(enriched, start=1):
            item['sequence'] = idx

        return enriched

    @classmethod
    def estimate_pick_time_minutes(cls, pick_list: list, avg_secs_per_item: float = 12.0) -> float:
        """
        Estimate pick completion time based on item count and avg picking speed.
        Includes zone travel time allowance.
        """
        item_count = sum(item.get('qty_required', 1) for item in pick_list)
        # Base time: items × avg_secs_per_item
        base_minutes = (item_count * avg_secs_per_item) / 60

        # Add zone transition time (5 min per unique zone)
        zones = set(item.get('zone_name') for item in pick_list)
        zone_time_minutes = len(zones) * 5

        return round(base_minutes + zone_time_minutes, 1)
