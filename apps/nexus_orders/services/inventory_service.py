from django.db import transaction

from apps.nexus_orders.models import Order


class InsufficientStockError(Exception):
    pass


class InventoryService:
    """
    All inventory operations for orders.
    Calls nexus_inventory models directly.
    Uses database transactions for atomicity.
    """

    @classmethod
    @transaction.atomic
    def soft_reserve(cls, order: Order) -> bool:
        """
        Called when order is created (PENDING_PAYMENT).
        Moves quantity from AVAILABLE → SOFT_RESERVED per line item.
        Returns True if all items reserved, False if any out of stock.
        On partial failure: rolls back entire transaction.
        """
        from apps.nexus_inventory.models import InventoryTransaction, StockBucket

        for item in order.line_items.filter(is_deleted=False):
            available = StockBucket.objects.filter(
                tenant=order.tenant,
                product=item.product,
                variant=item.variant,
                bucket_type='AVAILABLE',
            ).select_for_update().first()

            if not available or available.quantity < item.quantity:
                raise InsufficientStockError(
                    f"Insufficient stock for {item.sku}. "
                    f"Required: {item.quantity}, "
                    f"Available: {available.quantity if available else 0}"
                )

            # Decrement AVAILABLE
            available.quantity -= item.quantity
            available.save(update_fields=['quantity', 'updated_at'])

            # Increment SOFT_RESERVED
            soft_reserved, _ = StockBucket.objects.get_or_create(
                tenant=order.tenant,
                product=item.product,
                variant=item.variant,
                bucket_type='SOFT_RESERVED',
                defaults={'quantity': 0}
            )
            soft_reserved.quantity += item.quantity
            soft_reserved.save(update_fields=['quantity', 'updated_at'])

            # Create transaction record
            InventoryTransaction.objects.create(
                tenant=order.tenant,
                product=item.product,
                variant=item.variant,
                from_bucket=available,
                to_bucket=soft_reserved,
                quantity=item.quantity,
                reason='ORDER_SOFT_RESERVE',
                reference_type='ORDER',
                reference_id=str(order.id),
            )

        return True

    @classmethod
    @transaction.atomic
    def confirm_reservation(cls, order: Order) -> None:
        """
        Called on PENDING_PAYMENT → CONFIRMED.
        Moves SOFT_RESERVED → HARD_RESERVED.
        """
        from apps.nexus_inventory.models import InventoryTransaction, StockBucket

        for item in order.line_items.filter(is_deleted=False):
            soft_reserved = StockBucket.objects.filter(
                tenant=order.tenant,
                product=item.product,
                variant=item.variant,
                bucket_type='SOFT_RESERVED',
            ).select_for_update().first()

            if not soft_reserved or soft_reserved.quantity < item.quantity:
                raise InsufficientStockError(
                    f"Insufficient soft reserved stock for {item.sku}."
                )

            # Decrement SOFT_RESERVED
            soft_reserved.quantity -= item.quantity
            soft_reserved.save(update_fields=['quantity', 'updated_at'])

            # Increment HARD_RESERVED
            hard_reserved, _ = StockBucket.objects.get_or_create(
                tenant=order.tenant,
                product=item.product,
                variant=item.variant,
                bucket_type='HARD_RESERVED',
                defaults={'quantity': 0}
            )
            hard_reserved.quantity += item.quantity
            hard_reserved.save(update_fields=['quantity', 'updated_at'])

            # Create transaction record
            InventoryTransaction.objects.create(
                tenant=order.tenant,
                product=item.product,
                variant=item.variant,
                from_bucket=soft_reserved,
                to_bucket=hard_reserved,
                quantity=item.quantity,
                reason='ORDER_CONFIRMED',
                reference_type='ORDER',
                reference_id=str(order.id),
            )

    @classmethod
    @transaction.atomic
    def release_reservation(cls, order: Order) -> None:
        """
        Called on CANCELLED.
        Returns HARD_RESERVED (or SOFT_RESERVED) → AVAILABLE.
        """
        from apps.nexus_inventory.models import InventoryTransaction, StockBucket

        for item in order.line_items.filter(is_deleted=False):
            # Try HARD_RESERVED first (if order was confirmed)
            hard_reserved = StockBucket.objects.filter(
                tenant=order.tenant,
                product=item.product,
                variant=item.variant,
                bucket_type='HARD_RESERVED',
            ).select_for_update().first()

            if hard_reserved and hard_reserved.quantity >= item.effective_quantity:
                # Decrement HARD_RESERVED
                hard_reserved.quantity -= item.effective_quantity
                hard_reserved.save(update_fields=['quantity', 'updated_at'])

                # Increment AVAILABLE
                available, _ = StockBucket.objects.get_or_create(
                    tenant=order.tenant,
                    product=item.product,
                    variant=item.variant,
                    bucket_type='AVAILABLE',
                    defaults={'quantity': 0}
                )
                available.quantity += item.effective_quantity
                available.save(update_fields=['quantity', 'updated_at'])

                # Create transaction record
                InventoryTransaction.objects.create(
                    tenant=order.tenant,
                    product=item.product,
                    variant=item.variant,
                    from_bucket=hard_reserved,
                    to_bucket=available,
                    quantity=item.effective_quantity,
                    reason='ORDER_CANCELLED',
                    reference_type='ORDER',
                    reference_id=str(order.id),
                )
            else:
                # Try SOFT_RESERVED (if order was never confirmed)
                soft_reserved = StockBucket.objects.filter(
                    tenant=order.tenant,
                    product=item.product,
                    variant=item.variant,
                    bucket_type='SOFT_RESERVED',
                ).select_for_update().first()

                if soft_reserved and soft_reserved.quantity >= item.quantity:
                    soft_reserved.quantity -= item.quantity
                    soft_reserved.save(update_fields=['quantity', 'updated_at'])

                    available, _ = StockBucket.objects.get_or_create(
                        tenant=order.tenant,
                        product=item.product,
                        variant=item.variant,
                        bucket_type='AVAILABLE',
                        defaults={'quantity': 0}
                    )
                    available.quantity += item.quantity
                    available.save(update_fields=['quantity', 'updated_at'])

                    InventoryTransaction.objects.create(
                        tenant=order.tenant,
                        product=item.product,
                        variant=item.variant,
                        from_bucket=soft_reserved,
                        to_bucket=available,
                        quantity=item.quantity,
                        reason='ORDER_CANCELLED_PENDING',
                        reference_type='ORDER',
                        reference_id=str(order.id),
                    )

    @classmethod
    @transaction.atomic
    def decrement_on_pack(cls, order: Order) -> None:
        """
        Called on PACKED.
        Moves HARD_RESERVED → zero (goods leave warehouse).
        Creates DISPATCHED transaction record.
        """
        from apps.nexus_inventory.models import InventoryTransaction, StockBucket

        for item in order.line_items.filter(is_deleted=False):
            hard_reserved = StockBucket.objects.filter(
                tenant=order.tenant,
                product=item.product,
                variant=item.variant,
                bucket_type='HARD_RESERVED',
            ).select_for_update().first()

            if hard_reserved and hard_reserved.quantity >= item.quantity:
                # Decrement HARD_RESERVED to zero (goods leave)
                hard_reserved.quantity -= item.quantity
                hard_reserved.save(update_fields=['quantity', 'updated_at'])

                # Create transaction record for dispatch
                InventoryTransaction.objects.create(
                    tenant=order.tenant,
                    product=item.product,
                    variant=item.variant,
                    from_bucket=hard_reserved,
                    to_bucket=None,
                    quantity=item.quantity,
                    reason='ORDER_PACKED_DISPATCHED',
                    reference_type='ORDER',
                    reference_id=str(order.id),
                )

    @classmethod
    @transaction.atomic
    def return_to_stock(cls, order: Order, line_items=None) -> None:
        """
        Called on RTO_DELIVERED or QC_PASS.
        Increments AVAILABLE (goods returned to warehouse).
        Can be for the whole order (RTO) or specific line items (Customer Return).
        """
        from apps.nexus_inventory.models import InventoryTransaction, StockBucket

        # Use provided items or default to all non-deleted items in order
        items_to_process = line_items if line_items is not None else order.line_items.filter(is_deleted=False)

        for item in items_to_process:
            # Increment AVAILABLE
            available, _ = StockBucket.objects.get_or_create(
                tenant=order.tenant,
                product=item.product,
                variant=item.variant,
                bucket_type='AVAILABLE',
                defaults={'quantity': 0}
            )
            
            # Use effective quantity if it's an OrderLineItem, or .quantity if it's a ReturnLineItem
            qty = getattr(item, 'effective_quantity', getattr(item, 'quantity', 0))
            if qty <= 0:
                continue

            available.quantity += qty
            available.save(update_fields=['quantity', 'updated_at'])

            # Create transaction record
            InventoryTransaction.objects.create(
                tenant=order.tenant,
                product=item.product,
                variant=item.variant,
                from_bucket=None,
                to_bucket=available,
                quantity=qty,
                reason='RETURN_TO_STOCK',
                reference_type='ORDER',
                reference_id=str(order.id),
            )
