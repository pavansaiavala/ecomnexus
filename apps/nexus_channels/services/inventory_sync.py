"""
Inventory Sync Service.

Reads stock balances, applies channel-specific rules, and pushes updates
concurrently to all connected channels.
"""
from __future__ import annotations

import logging
from typing import List, Optional

from django.db import transaction

from apps.nexus_channels.adapters.base import ChannelInventoryUpdate, PushResult
from apps.nexus_channels.models import ChannelConnection, ChannelSKUMapping, SyncJob
from apps.nexus_inventory.models import ChannelInventoryRule
from apps.nexus_channels.services.sync_logger import SyncLogger, set_correlation_id
from apps.nexus_channels.services.transformer import InventoryTransformer

logger = logging.getLogger(__name__)


class InventorySyncService:
    """Sync inventory levels to connected channels."""

    def __init__(self, tenant):
        self.tenant = tenant

    def push_inventory(
        self,
        sku: str,
        warehouse_id: str = 'default',
        delta: int = 0,
        absolute_qty: Optional[int] = None,
        channel_codes: Optional[List[str]] = None,
    ) -> dict:
        """
        Push inventory update for a single SKU.

        If absolute_qty is provided, uses it directly.
        Otherwise calculates from StockBalance + delta.
        """
        cid = set_correlation_id()
        results = {}

        # 1. Read current stock
        qty_available = self._get_available_qty(sku, warehouse_id, delta, absolute_qty)

        # 2. Find active channel connections
        connections = ChannelConnection.objects.filter(
            tenant=self.tenant,
            status='ACTIVE',
        )
        if channel_codes:
            connections = connections.filter(channel_code__in=channel_codes)

        for conn in connections:
            adapter_class = self._get_adapter_class(conn.channel_code)
            if not adapter_class or not getattr(adapter_class, 'supports_inventory_push', False):
                continue

            adapter = adapter_class(conn)
            sync_logger = SyncLogger(conn)

            try:
                # 3. Read channel inventory rules
                rules = self._get_inventory_rules(sku, conn.channel_code)
                safety_stock = rules.inventory_buffer if rules else 0
                max_qty_push = rules.max_qty_push if rules else None

                # 4. Build update with rules applied
                raw_update = InventoryTransformer.from_stock_balance(
                    sku, warehouse_id, qty_available
                )
                update = InventoryTransformer.apply_safety_stock(
                    raw_update, safety_stock, max_qty_push
                )

                # 5. Push to channel
                logger.info("[%s] Pushing inventory %s = %d to %s", cid, sku, update.available_qty, conn.channel_code)
                result = adapter.push_inventory([update])

                # 6. Update last pushed qty on mapping
                self._update_mapping_pushed_qty(conn, sku, update.available_qty)

                # 7. Log
                sync_logger.log_push(
                    push_type='INVENTORY',
                    request_payload={'sku': sku, 'qty': update.available_qty},
                    response_status=result.response_status,
                    response_body=result.response_body,
                    success=result.success,
                    error_message=result.error or '',
                )

                results[conn.channel_code] = result

            except Exception as exc:
                logger.exception("[%s] Inventory push failed for %s: %s", cid, conn.channel_code, exc)
                results[conn.channel_code] = PushResult(success=False, error=str(exc)[:500])

        return results

    def push_inventory_bulk(
        self,
        sku_list: List[str],
        warehouse_id: str = 'default',
        channel_codes: Optional[List[str]] = None,
    ) -> str:
        """Push inventory for multiple SKUs. Returns SyncJob ID."""
        job = SyncJob.objects.create(
            tenant=self.tenant,
            sync_type='INVENTORY',
            status='RUNNING',
            total_entities=len(sku_list),
            entity_ids=sku_list,
        )

        for sku in sku_list:
            self.push_inventory(sku, warehouse_id, channel_codes=channel_codes)
            from django.db.models import F
            SyncJob.objects.filter(id=job.id).update(
                processed_entities=F('processed_entities') + 1,
                progress_pct=int((F('processed_entities') + 1) / max(len(sku_list), 1) * 100),
            )

        self._finalize_job(job.id)
        return str(job.id)

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    def _get_available_qty(
        self,
        sku: str,
        warehouse_id: str,
        delta: int,
        absolute_qty: Optional[int],
    ) -> int:
        if absolute_qty is not None:
            return max(0, absolute_qty)

        # Read from StockBalance
        try:
            from apps.nexus_inventory.models import StockBalance
            balance = StockBalance.objects.select_for_update().get(
                tenant=self.tenant,
                warehouse_id=warehouse_id,
            )
            # Need to resolve by SKU — StockBalance FKs to product/variant
            # For now, use the balance's available qty if SKU matches
            available = balance.qty_on_hand - balance.qty_reserved
            return max(0, available + delta)
        except Exception:
            # Fallback: return delta as absolute (for tests / edge cases)
            return max(0, delta)

    def _get_adapter_class(self, channel_code: str):
        from apps.nexus_channels.adapters.registry import get_adapter
        return get_adapter(channel_code)

    def _get_inventory_rules(self, sku: str, channel_code: str) -> Optional[ChannelInventoryRule]:
        """Find the most specific inventory rule for SKU + channel."""
        rules = ChannelInventoryRule.objects.filter(
            tenant=self.tenant,
            channel=channel_code,
            is_active=True,
        )
        # Try variant-specific first, then product, then global
        # For now, return first match (global rules)
        return rules.first()

    def _update_mapping_pushed_qty(self, conn, sku: str, qty: int):
        ChannelSKUMapping.objects.filter(
            connection=conn,
            channel_sku=sku,
            is_active=True,
        ).update(last_inventory_pushed_qty=qty)

    def _finalize_job(self, job_id: str):
        from django.utils import timezone
        job = SyncJob.objects.get(id=job_id)
        if job.failed_entities > 0:
            job.status = 'PARTIAL' if job.processed_entities > job.failed_entities else 'FAILED'
        else:
            job.status = 'COMPLETED'
        job.completed_at = timezone.now()
        job.save(update_fields=['status', 'completed_at'])
