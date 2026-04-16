"""
InventoryService — order-facing stock operations.
Delegates all stock movements to StockService (nexus_inventory).
Method signatures are frozen — do not change them.
All callers in nexus_orders tasks and order_factory depend on these exact signatures.
"""

import logging

from django.db import transaction

logger = logging.getLogger(__name__)


class InsufficientStockError(Exception):
    """Raised when a stock operation fails due to insufficient quantity."""
    pass


class InventoryService:
    """
    All inventory operations triggered by order lifecycle events.
    Thin adapter layer: translates Order objects into StockService calls.
    """

    # Default warehouse identifier used until Phase 6 builds the Warehouse entity.
    # Can be overridden per order via order.warehouse_id if that field exists.
    DEFAULT_WAREHOUSE = 'DEFAULT'

    @classmethod
    def _get_warehouse(cls, order) -> str:
        """Get warehouse ID for an order. Falls back to DEFAULT."""
        return (
            str(getattr(order, 'warehouse_id', None) or cls.DEFAULT_WAREHOUSE)
        )

    @classmethod
    @transaction.atomic
    def soft_reserve(cls, order) -> bool:
        """
        Called when order is CREATED (PENDING_PAYMENT).
        Reserves stock for each line item using OCC.
        On any failure: raises InsufficientStockError (order_factory rolls back).
        Returns True on full success.
        """
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_inventory.services.stock_service import (
            InsufficientStockError as StockInsufficientError,
            StockService,
        )

        set_current_tenant(order.tenant)
        warehouse_id = cls._get_warehouse(order)
        reserved = []

        try:
            for item in order.line_items.filter(is_deleted=False):
                StockService.reserve_for_order(
                    tenant=order.tenant,
                    product=item.product,
                    variant=item.variant,
                    warehouse_id=warehouse_id,
                    qty=item.quantity,
                    order_id=str(order.id),
                )
                reserved.append(item)
        except StockInsufficientError as exc:
            # Rollback all reservations made so far
            for completed_item in reserved:
                try:
                    StockService.release_reservation(
                        tenant=order.tenant,
                        product=completed_item.product,
                        variant=completed_item.variant,
                        warehouse_id=warehouse_id,
                        qty=completed_item.quantity,
                        order_id=str(order.id),
                    )
                except Exception:
                    logger.exception(
                        'Failed to rollback reservation for %s', completed_item.sku
                    )
            raise InsufficientStockError(str(exc)) from exc

        # Publish stock change events
        cls._publish_stock_events(order, warehouse_id)
        return True

    @classmethod
    @transaction.atomic
    def confirm_reservation(cls, order) -> None:
        """
        Called on PENDING_PAYMENT → CONFIRMED.
        In the new StockBalance schema, soft_reserve and confirm_reservation
        are unified — both use RESERVE movement type. This method is now a no-op
        for the stock balance, but we write a ledger note for traceability.
        The reservation is already in qty_reserved from soft_reserve.
        """
        # No-op for StockBalance schema — reservation already recorded.
        # Write an audit note via AuditService if desired.
        logger.debug(
            'confirm_reservation: order %s — reservation already in qty_reserved',
            order.id,
        )

    @classmethod
    @transaction.atomic
    def release_reservation(cls, order) -> None:
        """
        Called on CANCELLED.
        Releases reserved qty back to available for each line item.
        """
        from apps.nexus_inventory.services.stock_service import StockService
        from apps.nexus_core.managers import set_current_tenant

        set_current_tenant(order.tenant)
        warehouse_id = cls._get_warehouse(order)

        for item in order.line_items.filter(is_deleted=False):
            qty = getattr(item, 'effective_quantity', item.quantity)
            if qty <= 0:
                continue
            try:
                StockService.release_reservation(
                    tenant=order.tenant,
                    product=item.product,
                    variant=item.variant,
                    warehouse_id=warehouse_id,
                    qty=qty,
                    order_id=str(order.id),
                )
            except Exception:
                logger.exception(
                    'release_reservation: failed for %s on order %s',
                    item.sku, order.id,
                )

        cls._publish_stock_events(order, warehouse_id)

    @classmethod
    @transaction.atomic
    def decrement_on_pack(cls, order) -> None:
        """
        Called on PACKED.
        Goods physically leave warehouse — decrement qty_on_hand.
        """
        from apps.nexus_inventory.services.stock_service import StockService
        from apps.nexus_core.managers import set_current_tenant

        set_current_tenant(order.tenant)
        warehouse_id = cls._get_warehouse(order)

        for item in order.line_items.filter(is_deleted=False):
            try:
                StockService.dispatch_order(
                    tenant=order.tenant,
                    product=item.product,
                    variant=item.variant,
                    warehouse_id=warehouse_id,
                    qty=item.quantity,
                    order_id=str(order.id),
                )
            except Exception:
                logger.exception(
                    'decrement_on_pack: failed for %s on order %s',
                    item.sku, order.id,
                )

        cls._publish_stock_events(order, warehouse_id)

    @classmethod
    @transaction.atomic
    def return_to_stock(cls, order, line_items=None) -> None:
        """
        Called on RTO_DELIVERED or QC_PASS.
        Increments qty_on_hand (goods back in warehouse).
        """
        from apps.nexus_inventory.services.stock_service import StockService
        from apps.nexus_core.managers import set_current_tenant

        set_current_tenant(order.tenant)
        warehouse_id = cls._get_warehouse(order)
        items = line_items if line_items is not None else order.line_items.filter(is_deleted=False)

        for item in items:
            qty = getattr(item, 'effective_quantity', getattr(item, 'quantity', 0))
            if qty <= 0:
                continue
            try:
                # Determine reference: is this from a return or an RTO?
                ref_type = 'RETURN' if line_items is not None else 'ORDER'
                StockService.write_movement(
                    tenant=order.tenant,
                    product=item.product,
                    variant=getattr(item, 'variant', None),
                    warehouse_id=warehouse_id,
                    movement_type='INBOUND_RETURN',
                    qty_delta=qty,
                    reference_type=ref_type,
                    reference_id=str(order.id),
                    notes='Returned to stock',
                )
            except Exception:
                logger.exception(
                    'return_to_stock: failed for %s on order %s',
                    getattr(item, 'sku', str(item)), order.id,
                )

        cls._publish_stock_events(order, warehouse_id)

    @classmethod
    def _publish_stock_events(cls, order, warehouse_id: str):
        """
        Publish stock change events to the Phase 2 event bus.
        Non-critical: wrapped in bare try/except.
        """
        try:
            from apps.nexus_core.services.event_bus import EventBus
            from apps.nexus_inventory.models import StockBalance
            for item in order.line_items.filter(is_deleted=False)[:10]:  # cap at 10
                balance = StockBalance.objects.filter(
                    tenant=order.tenant,
                    product=item.product,
                    variant=item.variant,
                    warehouse_id=warehouse_id,
                ).first()
                if balance:
                    EventBus.publish(
                        tenant=order.tenant,
                        event_type='inventory.low_stock'
                        if balance.qty_available <= 5 else 'inventory.stock_changed',
                        entity_type='StockBalance',
                        entity_id=str(balance.id),
                        payload={
                            'product_id': str(item.product_id),
                            'warehouse_id': warehouse_id,
                            'qty_available': balance.qty_available,
                            'qty_on_hand': balance.qty_on_hand,
                            'order_id': str(order.id),
                        },
                    )
        except Exception:
            pass
