"""
SplitFulfilmentEngine — creates sub-orders when no single warehouse can fulfil all items.

Enabled by TenantSettings 'split_fulfillment_enabled' = True.
Warehouse config from TenantSettings 'warehouses' = [{"id":"WH-01","lat":19.07,"lng":72.87}, ...]

Phase 6 WMS will add a proper Warehouse entity. Until then, warehouse
coordinates are configured in TenantSettings as JSON.

Algorithm (DSA Section 2.2 — Nearest Warehouse With Stock):
1. For each warehouse, check if it can fulfil ALL line items.
2. Collect capable warehouses; rank by Haversine distance to shipping address.
3. If one found: assign that warehouse. Return it from assign_warehouse().
4. If none: if split enabled, greedy-assign each item to nearest warehouse with stock.
   Create one sub-order per warehouse group.
"""

import logging
import math

from django.db import transaction

logger = logging.getLogger(__name__)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Haversine distance in km between two lat/lng coordinates."""
    R = 6371
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2))
        * math.sin(dlon / 2) ** 2
    )
    return 2 * R * math.asin(math.sqrt(a))


class SplitFulfilmentEngine:

    @classmethod
    def is_enabled(cls, tenant) -> bool:
        from apps.nexus_core.models import TenantSettings
        return TenantSettings.get(tenant, 'split_fulfillment_enabled', False) in (
            True, 'true', '1', 'True',
        )

    @classmethod
    def assign_warehouse(cls, order) -> str | None:
        """
        Returns warehouse_id string if a single warehouse can fulfil the whole order.
        Returns None if split is required (caller checks is_enabled).
        Falls back to 'DEFAULT' if no warehouses configured.
        """
        from apps.nexus_core.models import TenantSettings
        from apps.nexus_inventory.models import StockBalance

        warehouses_cfg = TenantSettings.get(order.tenant, 'warehouses', [])
        if not warehouses_cfg:
            return 'DEFAULT'

        ship_coords = cls._parse_coords(order.shipping_address)
        line_items  = list(order.line_items.filter(is_deleted=False))

        candidates = []
        for wh in warehouses_cfg:
            wh_id = str(wh.get('id', wh.get('name', '')))
            can_fulfil = all(
                StockBalance.objects.filter(
                    tenant=order.tenant,
                    product=item.product,
                    variant=item.variant,
                    warehouse_id=wh_id,
                    qty_on_hand__gte=item.quantity,
                ).exists()
                for item in line_items
            )
            if can_fulfil:
                dist = 9999.0
                if ship_coords and wh.get('lat') and wh.get('lng'):
                    dist = haversine_km(wh['lat'], wh['lng'], ship_coords[0], ship_coords[1])
                candidates.append((dist, wh_id))

        if candidates:
            candidates.sort()
            return candidates[0][1]

        return None  # no single warehouse — split needed

    @classmethod
    @transaction.atomic
    def create_sub_orders(cls, parent_order) -> list:
        """
        Greedy-split parent_order across warehouses.
        Returns list of created sub-order Order instances.
        Each sub-order: own order_number, own inventory reservation, parent_order FK set.
        """
        from apps.nexus_core.models import TenantSettings
        from apps.nexus_inventory.models import StockBalance

        warehouses_cfg = TenantSettings.get(parent_order.tenant, 'warehouses', [])
        if not warehouses_cfg:
            logger.warning('split_fulfilment: no warehouses configured for tenant %s', parent_order.tenant_id)
            return []

        line_items = list(parent_order.line_items.filter(is_deleted=False))
        ship_coords = cls._parse_coords(parent_order.shipping_address)

        # Greedy: assign each item to the nearest warehouse that has stock for it
        item_assignments: dict[str, list] = {}  # {wh_id: [line_item, ...]}

        for item in line_items:
            best_wh = None
            best_dist = 9999.0
            for wh in warehouses_cfg:
                wh_id = str(wh.get('id', wh.get('name', '')))
                has_stock = StockBalance.objects.filter(
                    tenant=parent_order.tenant,
                    product=item.product,
                    variant=item.variant,
                    warehouse_id=wh_id,
                    qty_on_hand__gte=item.quantity,
                ).exists()
                if has_stock:
                    dist = 9999.0
                    if ship_coords and wh.get('lat') and wh.get('lng'):
                        dist = haversine_km(wh['lat'], wh['lng'], ship_coords[0], ship_coords[1])
                    if dist < best_dist:
                        best_dist = dist
                        best_wh = wh_id
            if best_wh:
                item_assignments.setdefault(best_wh, []).append(item)
            else:
                logger.error('split_fulfilment: no stock found for %s on any warehouse', item.sku)

        if not item_assignments:
            return []

        sub_orders = []
        total = len(item_assignments)

        for idx, (wh_id, items) in enumerate(item_assignments.items(), start=1):
            sub = cls._make_sub_order(parent_order, wh_id, items, idx, total)
            sub_orders.append(sub)

        logger.info(
            'split_fulfilment: parent=%s → %d sub-orders',
            parent_order.order_number, len(sub_orders),
        )
        return sub_orders

    @classmethod
    def _make_sub_order(cls, parent, warehouse_id, line_items, index, total):
        from apps.nexus_orders.models import Order, OrderLineItem, OrderStatus

        sub = Order.objects.create(
            tenant=parent.tenant,
            parent_order=parent,
            is_sub_order=True,
            split_shipment_index=index,
            split_shipment_total=total,
            channel=parent.channel,
            fulfilment_type=parent.fulfilment_type,
            external_order_id=parent.external_order_id,
            customer=parent.customer,
            shipping_address=parent.shipping_address,
            billing_address=parent.billing_address,
            payment_method=parent.payment_method,
            payment_status=parent.payment_status,
            comm_channel=parent.comm_channel,
            currency=parent.currency,
            is_cod=parent.is_cod,
            seller_state_code=parent.seller_state_code,
            buyer_state_code=parent.buyer_state_code,
            is_interstate=parent.is_interstate,
            warehouse_id=warehouse_id,
            operator_notes=f'Split sub-order {index}/{total} from {parent.order_number}',
            priority=parent.priority,
            status=OrderStatus.CONFIRMED,
            created_by=parent.created_by,
        )

        subtotal = 0
        for item in line_items:
            OrderLineItem.objects.create(
                tenant=parent.tenant,
                order=sub,
                product=item.product,
                variant=item.variant,
                sku=item.sku,
                product_name=item.product_name,
                variant_name=item.variant_name,
                hsn_code=item.hsn_code,
                quantity=item.quantity,
                unit_price_paise=item.unit_price_paise,
                line_discount_paise=item.line_discount_paise,
                line_total_paise=item.line_total_paise,
                cost_price_paise=item.cost_price_paise,
                created_by=parent.created_by,
            )
            subtotal += item.line_total_paise

        sub.subtotal_paise    = subtotal
        sub.grand_total_paise = subtotal
        sub.save(update_fields=['subtotal_paise', 'grand_total_paise', 'updated_at'])
        return sub

    @staticmethod
    def _parse_coords(shipping_address: dict) -> tuple | None:
        try:
            lat = float(shipping_address.get('lat', 0) or 0)
            lng = float(shipping_address.get('lng', 0) or 0)
            if lat and lng:
                return (lat, lng)
        except (ValueError, TypeError):
            pass
        return None
