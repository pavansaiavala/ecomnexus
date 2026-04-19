"""
WarehouseRouter — picks the best available warehouse for an order.

Warehouses are filtered to is_active=True + is_accepting_orders=True, then
ranked by priority (lower = higher priority). The first warehouse that has
sufficient stock for all order lines is returned.
"""
from __future__ import annotations

import logging
from typing import Optional

logger = logging.getLogger(__name__)


class WarehouseRouter:

    @classmethod
    def pick_warehouse_for_order(cls, order, tenant) -> Optional["Warehouse"]:  # noqa: F821
        """
        Returns the best warehouse to fulfill this order, or None if no single
        warehouse has all required stock and is accepting orders.
        """
        from apps.nexus_wms.models import Warehouse

        required = [
            (line.product_id, getattr(line, 'variant_id', None), line.quantity)
            for line in order.line_items.filter(is_deleted=False)
        ]

        candidates = Warehouse.objects.filter(
            tenant=tenant,
            is_active=True,
            is_accepting_orders=True,
        ).order_by('priority', 'code')

        for wh in candidates:
            if cls._has_full_stock(wh, required):
                return wh

        logger.warning(
            'No single warehouse can fulfill order %s for tenant %s',
            order.order_number, tenant.id,
        )
        return None

    @classmethod
    def _has_full_stock(cls, warehouse, required_skus) -> bool:
        """Returns True if the warehouse can cover all (product, variant, qty) tuples."""
        try:
            from apps.nexus_inventory.models import StockBucket
        except ImportError:
            return False

        for product_id, variant_id, qty_needed in required_skus:
            qs = StockBucket.objects.filter(
                warehouse_id=warehouse.pk,
                product_id=product_id,
                bucket_type='AVAILABLE',
            )
            if variant_id:
                qs = qs.filter(variant_id=variant_id)

            available = sum(b.quantity for b in qs) if qs.exists() else 0
            if available < qty_needed:
                return False

        return True
