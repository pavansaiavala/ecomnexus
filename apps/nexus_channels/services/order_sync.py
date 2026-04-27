"""
Order Sync Service (Inbound).

Processes webhooks from channels, deduplicates, transforms to Nexus orders,
and reserves inventory.
"""
from __future__ import annotations

import logging
from typing import Optional

from django.db import transaction
from django.utils import timezone

from apps.nexus_channels.adapters.base import ChannelOrder
from apps.nexus_channels.models import ChannelConnection, ChannelWebhookLog
from apps.nexus_channels.services.credentials import decrypt_credentials
from apps.nexus_channels.services.sku_mapper import SKUMapper, SKUMappingNotFound
from apps.nexus_channels.services.sync_logger import SyncLogger, get_correlation_id, set_correlation_id

logger = logging.getLogger(__name__)


class OrderSyncService:
    """Process inbound channel webhooks into Nexus orders."""

    def __init__(self, tenant):
        self.tenant = tenant

    def process_webhook(self, webhook_log_id: str) -> dict:
        """
        Process a logged webhook asynchronously.

        Steps:
        1. Load webhook log
        2. Verify signature (if not already verified)
        3. Deduplicate via channel_event_id
        4. Parse to ChannelOrder
        5. Resolve SKUs
        6. Create Nexus Order
        7. Reserve inventory
        8. Mark webhook processed
        """
        cid = set_correlation_id()
        log = ChannelWebhookLog.objects.select_related('connection').get(id=webhook_log_id)
        conn = log.connection
        sync_logger = SyncLogger(conn)

        try:
            # 1. Verify signature if not already done
            if not log.signature_valid:
                adapter_class = self._get_adapter_class(conn.channel_code)
                if adapter_class:
                    adapter = adapter_class(conn)
                    # Reconstruct body from payload
                    body_bytes = str(log.payload).encode('utf-8')
                    headers = log.payload.get('_headers', {})
                    if adapter.verify_webhook(headers, body_bytes):
                        log.signature_valid = True
                        log.save(update_fields=['signature_valid'])
                    else:
                        raise OrderSyncError("Webhook signature verification failed")

            # 2. Deduplicate
            if log.processing_result in ('SUCCESS', 'DROPPED_DUPLICATE'):
                logger.info("[%s] Webhook %s already processed, skipping", cid, log.id)
                return {'status': 'skipped', 'reason': 'already_processed'}

            # 3. Parse order
            adapter_class = self._get_adapter_class(conn.channel_code)
            adapter = adapter_class(conn)
            channel_order = adapter.parse_order_webhook(log.payload)

            # 4. Resolve SKUs
            mapper = SKUMapper(conn)
            resolved_items = []
            unresolved_skus = []
            for li in channel_order.line_items:
                try:
                    variant_id = mapper.channel_to_nexus(li.channel_sku)
                    resolved_items.append({
                        'channel_sku': li.channel_sku,
                        'variant_id': variant_id,
                        'quantity': li.quantity,
                        'unit_price_paise': li.unit_price_paise,
                        'tax_paise': li.tax_paise,
                    })
                except SKUMappingNotFound:
                    unresolved_skus.append(li.channel_sku)

            if unresolved_skus:
                # Log and quarantine — don't fail entirely
                logger.warning("[%s] Unmapped SKUs in order %s: %s", cid, channel_order.channel_order_id, unresolved_skus)
                sync_logger.mark_webhook_processed(
                    log.id,
                    result='FAILED',
                    error=f"Unmapped SKUs: {unresolved_skus}",
                )
                return {'status': 'failed', 'reason': 'unmapped_skus', 'skus': unresolved_skus}

            # 5. Create Nexus Order
            order_id = self._create_nexus_order(channel_order, resolved_items, conn)

            # 6. Reserve inventory
            self._reserve_inventory(order_id, resolved_items)

            # 7. Mark processed
            sync_logger.mark_webhook_processed(log.id, result='SUCCESS')

            logger.info("[%s] Order %s created from %s webhook", cid, order_id, conn.channel_code)
            return {'status': 'success', 'order_id': order_id}

        except Exception as exc:
            logger.exception("[%s] Failed to process webhook %s: %s", cid, log.id, exc)
            sync_logger.mark_webhook_processed(log.id, result='FAILED', error=str(exc)[:2000])
            return {'status': 'failed', 'reason': str(exc)}

    # ------------------------------------------------------------------
    # Order Creation
    # ------------------------------------------------------------------

    @transaction.atomic
    def _create_nexus_order(self, channel_order: ChannelOrder, resolved_items: list, conn: ChannelConnection) -> str:
        """Create a Nexus Order from channel order data."""
        from apps.nexus_customers.models import Customer
        from apps.nexus_orders.models import Order, OrderLineItem, OrderStatus

        # Get or create customer
        customer, _ = Customer.objects.get_or_create(
            tenant=self.tenant,
            phone=channel_order.customer.phone or '0000000000',
            defaults={
                'name': channel_order.customer.name,
                'email': channel_order.customer.email,
                'source_channel': conn.channel_code,
            },
        )

        # Create order
        order = Order.objects.create(
            tenant=self.tenant,
            channel=conn.channel_code,
            external_order_id=channel_order.channel_order_id,
            customer=customer,
            shipping_address={
                'name': channel_order.shipping_address.name,
                'line1': channel_order.shipping_address.line1,
                'line2': channel_order.shipping_address.line2,
                'city': channel_order.shipping_address.city,
                'state': channel_order.shipping_address.state,
                'pincode': channel_order.shipping_address.pincode,
                'country': channel_order.shipping_address.country,
                'phone': channel_order.shipping_address.phone,
            },
            billing_address={
                'name': channel_order.billing_address.name,
                'line1': channel_order.billing_address.line1,
                'line2': channel_order.billing_address.line2,
                'city': channel_order.billing_address.city,
                'state': channel_order.billing_address.state,
                'pincode': channel_order.billing_address.pincode,
                'country': channel_order.billing_address.country,
            },
            status=OrderStatus.PENDING,
            payment_method=channel_order.payment_method,
            payment_status='paid' if channel_order.payment_status == 'paid' else 'pending',
            subtotal_paise=channel_order.subtotal_paise,
            grand_total_paise=channel_order.grand_total_paise,
            currency='INR',
            source_metadata=channel_order.channel_metadata,
            is_cod=channel_order.payment_method.lower() == 'cod',
        )

        # Create line items
        for item in resolved_items:
            OrderLineItem.objects.create(
                tenant=self.tenant,
                order=order,
                sku=item['channel_sku'],
                product_name=item.get('name', item['channel_sku']),
                quantity=item['quantity'],
                unit_price_paise=item['unit_price_paise'],
                tax_paise=item.get('tax_paise', 0),
                line_total_paise=item['unit_price_paise'] * item['quantity'],
            )

        return str(order.id)

    def _reserve_inventory(self, order_id: str, resolved_items: list):
        """Soft-reserve inventory for the order."""
        try:
            from apps.nexus_orders.services.inventory_service import InventoryService
            # The InventoryService may expect an Order object
            order = __import__('apps.nexus_orders.models', fromlist=['Order']).Order.objects.get(id=order_id)
            InventoryService.soft_reserve(order)
        except Exception as exc:
            logger.warning("Inventory reservation failed for order %s: %s", order_id, exc)

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    def _get_adapter_class(self, channel_code: str):
        from apps.nexus_channels.adapters.registry import get_adapter
        return get_adapter(channel_code)


class OrderSyncError(Exception):
    pass
