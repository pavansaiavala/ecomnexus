"""
StockService — the single interface for all stock movements.

Design principles:
1. Every stock movement writes to BOTH StockLedger (immutable log) AND
   StockBalance (materialised cache) within the SAME transaction.atomic() block.
2. StockBalance updates use SELECT FOR UPDATE for concurrency safety.
3. The OCC retry loop is implemented for reserve/release operations where
   concurrent reads are most likely.
4. StockService REPLACES InventoryService for new code.
   InventoryService in nexus_orders is rewritten to call StockService.

All methods are @classmethod. No instance state.
"""

import logging
import time

from django.db import IntegrityError, transaction

logger = logging.getLogger(__name__)

MAX_RETRIES = 3
RETRY_BASE_MS = 10  # exponential backoff base


class StockError(Exception):
    """Base exception for stock operation failures."""
    pass


class InsufficientStockError(StockError):
    """Raised when reservation fails due to insufficient available stock."""
    pass


class ConcurrentUpdateError(StockError):
    """Raised when OCC retry limit is exceeded."""
    pass


class StockService:

    # ── Core dual-write: ledger + balance ─────────────────────────────────────

    @classmethod
    @transaction.atomic
    def write_movement(
        cls,
        tenant,
        product,
        warehouse_id: str,
        movement_type: str,
        qty_delta: int,
        reference_type: str,
        reference_id: str,
        notes: str = '',
        performed_by=None,
        variant=None,
    ) -> 'StockLedger':
        """
        The atomic core of all stock movements.
        Writes StockLedger entry + updates StockBalance in one transaction.

        Acquires SELECT FOR UPDATE on StockBalance to prevent concurrent writes.
        Raises InsufficientStockError if qty_on_hand would go negative.

        Returns the created StockLedger entry.
        """
        from apps.nexus_inventory.models import StockBalance, StockLedger

        # 1. Get or create StockBalance with row lock
        balance, _ = StockBalance.objects.select_for_update().get_or_create(
            tenant=tenant,
            product=product,
            variant=variant,
            warehouse_id=warehouse_id,
            defaults={
                'qty_on_hand': 0,
                'qty_reserved': 0,
                'qty_incoming': 0,
                'qty_quarantine': 0,
            },
        )

        # 2. Apply delta based on movement type
        new_on_hand = balance.qty_on_hand
        new_reserved = balance.qty_reserved
        new_incoming = balance.qty_incoming
        new_quarantine = balance.qty_quarantine

        if movement_type in (
            'INBOUND_PO', 'INBOUND_RETURN', 'INBOUND_TRANSFER',
            'INBOUND_ADJUSTMENT', 'ADJUSTMENT_INCREASE',
        ):
            new_on_hand += abs(qty_delta)

        elif movement_type in (
            'OUTBOUND_ORDER', 'OUTBOUND_TRANSFER', 'OUTBOUND_SCRAPPED',
            'OUTBOUND_ADJUSTMENT', 'ADJUSTMENT_DECREASE',
        ):
            new_on_hand -= abs(qty_delta)
            if new_on_hand < 0:
                raise InsufficientStockError(
                    f'Insufficient stock: {product.sku} @ {warehouse_id}. '
                    f'on_hand={balance.qty_on_hand}, requested={abs(qty_delta)}'
                )

        elif movement_type == 'RESERVE':
            # Reserve: decrement available by incrementing reserved
            # Does NOT change qty_on_hand
            available = balance.qty_on_hand - balance.qty_reserved
            if available < abs(qty_delta):
                raise InsufficientStockError(
                    f'Insufficient available stock to reserve: {product.sku}. '
                    f'available={available}, requested={abs(qty_delta)}'
                )
            new_reserved += abs(qty_delta)

        elif movement_type == 'RESERVE_RELEASE':
            # Release reservation: decrement reserved (return to available)
            new_reserved = max(0, balance.qty_reserved - abs(qty_delta))

        elif movement_type == 'CYCLE_COUNT_RECONCILE':
            # qty_delta can be positive or negative
            new_on_hand += qty_delta
            if new_on_hand < 0:
                raise InsufficientStockError(
                    f'Cycle count reconciliation would make {product.sku} negative.'
                )

        else:
            raise StockError(f'Unknown movement_type: {movement_type}')

        # 3. Update balance
        balance.qty_on_hand = new_on_hand
        balance.qty_reserved = new_reserved
        balance.qty_incoming = new_incoming
        balance.qty_quarantine = new_quarantine
        balance.save(update_fields=[
            'qty_on_hand', 'qty_reserved', 'qty_incoming',
            'qty_quarantine', 'updated_at',
        ])

        # 4. Write immutable ledger entry
        ledger_entry = StockLedger.objects.create(
            tenant=tenant,
            product=product,
            variant=variant,
            warehouse_id=warehouse_id,
            movement_type=movement_type,
            qty_delta=qty_delta,
            balance_after=new_on_hand,
            reference_type=reference_type,
            reference_id=str(reference_id),
            notes=notes,
            created_by=performed_by,
        )

        return ledger_entry

    # ── OCC-based reservation (used by order flow) ────────────────────────────

    @classmethod
    def reserve_for_order(
        cls,
        tenant,
        product,
        variant,
        warehouse_id: str,
        qty: int,
        order_id: str,
    ) -> 'StockLedger':
        """
        OCC-based stock reservation for an order line item.
        Retries up to MAX_RETRIES times with exponential backoff.

        Unlike write_movement (which uses SELECT FOR UPDATE), this method
        uses the OCC pattern: read updated_at, attempt UPDATE WHERE updated_at = version.
        This avoids holding row locks during the application logic, which is
        safer under high concurrency.

        Raises InsufficientStockError on insufficient stock.
        Raises ConcurrentUpdateError after MAX_RETRIES exhausted.
        """
        from apps.nexus_inventory.models import StockBalance, StockLedger

        for attempt in range(MAX_RETRIES):
            try:
                # Read current state + version
                balance = StockBalance.objects.filter(
                    tenant=tenant,
                    product=product,
                    variant=variant,
                    warehouse_id=warehouse_id,
                ).first()

                if not balance:
                    raise InsufficientStockError(
                        f'No stock balance found for {product.sku} @ {warehouse_id}'
                    )

                available = balance.qty_on_hand - balance.qty_reserved
                if available < qty:
                    raise InsufficientStockError(
                        f'Insufficient stock: {product.sku} @ {warehouse_id}. '
                        f'available={available}, requested={qty}'
                    )

                version = balance.updated_at

                # Attempt OCC update — WHERE updated_at = version (atomic version check)
                with transaction.atomic():
                    rows_updated = StockBalance.objects.filter(
                        tenant=tenant,
                        product=product,
                        variant=variant,
                        warehouse_id=warehouse_id,
                        updated_at=version,   # OCC version check
                    ).update(
                        qty_reserved=balance.qty_reserved + qty,
                    )

                    if rows_updated == 0:
                        # Another write occurred between our read and update — retry
                        logger.debug(
                            'OCC version conflict for %s attempt %d/%d',
                            product.sku, attempt + 1, MAX_RETRIES,
                        )
                        if attempt < MAX_RETRIES - 1:
                            sleep_ms = RETRY_BASE_MS * (2 ** attempt)
                            time.sleep(sleep_ms / 1000.0)
                            continue
                        else:
                            raise ConcurrentUpdateError(
                                f'OCC retry limit exceeded for {product.sku}'
                            )

                    # OCC succeeded — write ledger entry
                    balance.refresh_from_db()
                    entry = StockLedger.objects.create(
                        tenant=tenant,
                        product=product,
                        variant=variant,
                        warehouse_id=warehouse_id,
                        movement_type='RESERVE',
                        qty_delta=-qty,   # Negative: reduces available
                        balance_after=balance.qty_on_hand,
                        reference_type='ORDER',
                        reference_id=str(order_id),
                    )
                    return entry

            except (InsufficientStockError, ConcurrentUpdateError):
                raise
            except Exception as exc:
                if attempt == MAX_RETRIES - 1:
                    raise ConcurrentUpdateError(
                        f'Reserve failed after {MAX_RETRIES} attempts: {exc}'
                    ) from exc
                time.sleep(RETRY_BASE_MS * (2 ** attempt) / 1000.0)

        raise ConcurrentUpdateError(f'OCC exhausted for {product.sku}')

    # ── Convenience methods for specific movement types ────────────────────────

    @classmethod
    def release_reservation(
        cls, tenant, product, variant, warehouse_id: str,
        qty: int, order_id: str,
    ) -> 'StockLedger':
        """Release a stock reservation (order cancelled)."""
        return cls.write_movement(
            tenant=tenant, product=product, variant=variant,
            warehouse_id=warehouse_id,
            movement_type='RESERVE_RELEASE',
            qty_delta=qty,
            reference_type='ORDER',
            reference_id=str(order_id),
            notes=f'Reservation released for cancelled order {order_id}',
        )

    @classmethod
    def dispatch_order(
        cls, tenant, product, variant, warehouse_id: str,
        qty: int, order_id: str,
    ) -> 'StockLedger':
        """
        Goods physically leave warehouse (order packed/dispatched).
        Decrements both qty_on_hand and qty_reserved.
        """
        # First release the reservation
        cls.write_movement(
            tenant=tenant, product=product, variant=variant,
            warehouse_id=warehouse_id,
            movement_type='RESERVE_RELEASE',
            qty_delta=qty,
            reference_type='ORDER', reference_id=str(order_id),
        )
        # Then deduct from on_hand
        return cls.write_movement(
            tenant=tenant, product=product, variant=variant,
            warehouse_id=warehouse_id,
            movement_type='OUTBOUND_ORDER',
            qty_delta=-qty,
            reference_type='ORDER', reference_id=str(order_id),
            notes=f'Dispatched for order {order_id}',
        )

    @classmethod
    def receive_return(
        cls, tenant, product, variant, warehouse_id: str,
        qty: int, return_id: str,
    ) -> 'StockLedger':
        """Customer return received, QC passed — restock."""
        return cls.write_movement(
            tenant=tenant, product=product, variant=variant,
            warehouse_id=warehouse_id,
            movement_type='INBOUND_RETURN',
            qty_delta=qty,
            reference_type='RETURN', reference_id=str(return_id),
        )

    @classmethod
    def adjust_stock(
        cls, tenant, product, variant, warehouse_id: str,
        qty_delta: int, reason: str, performed_by=None,
    ) -> 'StockLedger':
        """Manual stock adjustment (positive or negative)."""
        movement_type = 'ADJUSTMENT_INCREASE' if qty_delta > 0 else 'ADJUSTMENT_DECREASE'
        return cls.write_movement(
            tenant=tenant, product=product, variant=variant,
            warehouse_id=warehouse_id,
            movement_type=movement_type,
            qty_delta=qty_delta,
            reference_type='ADJUSTMENT',
            reference_id='manual',
            notes=reason,
            performed_by=performed_by,
        )

    # ── Atomic warehouse-to-warehouse transfer ────────────────────────────────

    @classmethod
    @transaction.atomic
    def transfer_between_warehouses(
        cls,
        tenant,
        product,
        variant,
        from_warehouse_id: str,
        to_warehouse_id: str,
        qty: int,
        reference_id: str,
        notes: str = '',
        performed_by=None,
    ) -> tuple:
        """
        Atomically transfer stock from one warehouse to another.

        Closes: INV-007 (non-atomic transfer legs)

        Both the OUTBOUND_TRANSFER leg and the INBOUND_TRANSFER leg are
        written inside a single transaction.atomic() block.  SELECT FOR UPDATE
        is held on both StockBalance rows for the duration of the transaction
        to prevent concurrent double-transfers.

        If either leg raises (e.g. InsufficientStockError), the ENTIRE
        transaction rolls back — neither warehouse's balance changes.

        Returns (outbound_ledger_entry, inbound_ledger_entry).
        """
        from apps.nexus_inventory.models import StockBalance, StockLedger

        if qty <= 0:
            raise StockError(f'Transfer qty must be positive, got {qty}')

        if from_warehouse_id == to_warehouse_id:
            raise StockError('Source and destination warehouse must differ')

        # Lock both balance rows in a deterministic order to avoid deadlocks.
        # We sort by warehouse_id string so concurrent transfers always lock
        # in the same order.
        warehouse_ids_sorted = sorted([from_warehouse_id, to_warehouse_id])

        # Acquire SELECT FOR UPDATE on both rows (or create them).
        balances = {}
        for wh_id in warehouse_ids_sorted:
            balance, _ = StockBalance.objects.select_for_update().get_or_create(
                tenant=tenant,
                product=product,
                variant=variant,
                warehouse_id=wh_id,
                defaults={
                    'qty_on_hand': 0,
                    'qty_reserved': 0,
                    'qty_incoming': 0,
                    'qty_quarantine': 0,
                },
            )
            balances[wh_id] = balance

        from_balance = balances[from_warehouse_id]
        to_balance = balances[to_warehouse_id]

        # Validate source has enough stock
        if from_balance.qty_on_hand < qty:
            raise InsufficientStockError(
                f'Insufficient stock to transfer: {product.sku} @ {from_warehouse_id}. '
                f'on_hand={from_balance.qty_on_hand}, requested={qty}'
            )

        # ── Leg 1: debit source warehouse ────────────────────────────────────
        from_balance.qty_on_hand -= qty
        from_balance.save(update_fields=['qty_on_hand', 'updated_at'])

        outbound_entry = StockLedger.objects.create(
            tenant=tenant,
            product=product,
            variant=variant,
            warehouse_id=from_warehouse_id,
            movement_type='OUTBOUND_TRANSFER',
            qty_delta=-qty,
            balance_after=from_balance.qty_on_hand,
            reference_type='TRANSFER',
            reference_id=str(reference_id),
            notes=notes or f'Transfer to {to_warehouse_id}',
            created_by=performed_by,
        )

        # ── Leg 2: credit destination warehouse ──────────────────────────────
        to_balance.qty_on_hand += qty
        to_balance.save(update_fields=['qty_on_hand', 'updated_at'])

        inbound_entry = StockLedger.objects.create(
            tenant=tenant,
            product=product,
            variant=variant,
            warehouse_id=to_warehouse_id,
            movement_type='INBOUND_TRANSFER',
            qty_delta=qty,
            balance_after=to_balance.qty_on_hand,
            reference_type='TRANSFER',
            reference_id=str(reference_id),
            notes=notes or f'Transfer from {from_warehouse_id}',
            created_by=performed_by,
        )

        logger.info(
            'Atomic transfer complete: %s qty=%d %s → %s ref=%s',
            product.sku, qty, from_warehouse_id, to_warehouse_id, reference_id,
        )

        return outbound_entry, inbound_entry

    @classmethod
    def get_balance(cls, tenant, product, variant, warehouse_id: str) -> dict:
        """Return current balance dict for a SKU+warehouse. O(1) lookup."""
        from apps.nexus_inventory.models import StockBalance
        try:
            b = StockBalance.objects.get(
                tenant=tenant,
                product=product,
                variant=variant,
                warehouse_id=warehouse_id,
            )
            return {
                'qty_on_hand': b.qty_on_hand,
                'qty_reserved': b.qty_reserved,
                'qty_available': b.qty_available,
                'qty_incoming': b.qty_incoming,
                'qty_quarantine': b.qty_quarantine,
                'updated_at': b.updated_at,
            }
        except StockBalance.DoesNotExist:
            return {
                'qty_on_hand': 0, 'qty_reserved': 0, 'qty_available': 0,
                'qty_incoming': 0, 'qty_quarantine': 0, 'updated_at': None,
            }
