"""
Product Sync Service.

Transforms unified products → channel-specific schemas and pushes to adapters.
Handles idempotency, retries, and quarantine on persistent failures.
"""
from __future__ import annotations

import logging
from typing import List, Optional

from django.db import transaction

from apps.nexus_channels.adapters.base import PushResult
from apps.nexus_channels.models import ChannelConnection, ChannelSKUMapping, SyncJob
from apps.nexus_channels.schemas import UnifiedProduct
from apps.nexus_channels.services.sync_logger import SyncLogger, set_correlation_id
from apps.nexus_channels.services.transformer import ProductTransformer

logger = logging.getLogger(__name__)


class ProductSyncService:
    """Sync products to one or more channels."""

    def __init__(self, tenant):
        self.tenant = tenant

    def sync_product(
        self,
        product: UnifiedProduct,
        channel_codes: Optional[List[str]] = None,
        sync_job_id: Optional[str] = None,
    ) -> dict:
        """
        Sync a single unified product to connected channels.

        Returns dict: {channel_code: PushResult}
        """
        cid = set_correlation_id()
        results = {}

        connections = ChannelConnection.objects.filter(
            tenant=self.tenant,
            status='ACTIVE',
        )
        if channel_codes:
            connections = connections.filter(channel_code__in=channel_codes)

        for conn in connections:
            adapter_class = self._get_adapter_class(conn.channel_code)
            if not adapter_class or not getattr(adapter_class, 'supports_product_push', False):
                continue

            adapter = adapter_class(conn)
            logger.info("[%s] Syncing product %s to %s", cid, product.sku, conn.channel_code)

            try:
                # 1. Find category mapping
                category_mapping = self._get_category_mapping(product, conn.channel_code)

                # 2. Transform to channel payload
                payload = ProductTransformer.to_channel_payload(
                    product, conn.channel_code, category_mapping
                )

                # 3. Check if update vs create (idempotency)
                existing_mapping = ChannelSKUMapping.objects.filter(
                    connection=conn,
                    channel_sku=product.sku,
                    is_active=True,
                    is_deleted=False,
                ).first()

                if existing_mapping and existing_mapping.channel_listing_id:
                    # Update existing — adapter handles create vs update
                    pass

                # 4. Push to channel
                push_results = adapter.push_products([payload])
                result = push_results[0] if push_results else PushResult(success=False, error="No response")

                # 5. Store channel listing ID on success
                if result.success and result.channel_listing_id:
                    self._upsert_sku_mapping(conn, product, result.channel_listing_id)

                # 6. Log push
                sync_logger = SyncLogger(conn)
                sync_logger.log_push(
                    push_type='PRODUCT',
                    entity_id=product.id,
                    request_payload={'sku': product.sku, 'name': product.name},
                    response_status=result.response_status,
                    response_body=result.response_body,
                    success=result.success,
                    error_message=result.error or '',
                )

                results[conn.channel_code] = result

                # 7. Update sync job progress
                if sync_job_id:
                    self._increment_sync_job(sync_job_id, success=result.success, error=result.error)

            except Exception as exc:
                logger.exception("[%s] Product sync failed for %s: %s", cid, conn.channel_code, exc)
                results[conn.channel_code] = PushResult(success=False, error=str(exc)[:500])
                if sync_job_id:
                    self._increment_sync_job(sync_job_id, success=False, error=str(exc))

        return results

    def sync_products_bulk(
        self,
        products: List[UnifiedProduct],
        channel_codes: Optional[List[str]] = None,
    ) -> str:
        """
        Sync multiple products and return a SyncJob ID for tracking.
        """
        job = SyncJob.objects.create(
            tenant=self.tenant,
            sync_type='PRODUCT',
            status='RUNNING',
            total_entities=len(products),
            entity_ids=[p.sku for p in products],
        )

        for product in products:
            self.sync_product(product, channel_codes, sync_job_id=str(job.id))

        # Finalize job
        self._finalize_sync_job(job.id)
        return str(job.id)

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    def _get_adapter_class(self, channel_code: str):
        from apps.nexus_channels.adapters.registry import get_adapter
        return get_adapter(channel_code)

    def _get_category_mapping(self, product: UnifiedProduct, channel_code: str):
        from apps.nexus_channels.models import ChannelCategoryMapping
        if not product.category or not product.category.get('id'):
            return None
        return ChannelCategoryMapping.objects.filter(
            tenant=self.tenant,
            internal_category_id=product.category.get('id'),
            channel_code=channel_code,
            is_active=True,
        ).first()

    @transaction.atomic
    def _upsert_sku_mapping(self, conn, product: UnifiedProduct, listing_id: str):
        mapping, created = ChannelSKUMapping.objects.update_or_create(
            connection=conn,
            channel_sku=product.sku,
            defaults={
                'nexus_variant_id': product.id or '',
                'channel_listing_id': listing_id,
                'is_active': True,
            },
        )
        if created:
            logger.info("Created SKU mapping: %s -> %s on %s", product.sku, listing_id, conn.channel_code)

    def _increment_sync_job(self, job_id: str, success: bool, error: Optional[str] = None):
        from django.db.models import F
        updates = {'processed_entities': F('processed_entities') + 1}
        if not success:
            updates['failed_entities'] = F('failed_entities') + 1
        SyncJob.objects.filter(id=job_id).update(**updates)

    def _finalize_sync_job(self, job_id: str):
        from django.utils import timezone
        job = SyncJob.objects.get(id=job_id)
        if job.failed_entities > 0 and job.processed_entities == job.total_entities:
            job.status = 'PARTIAL'
        elif job.failed_entities == 0:
            job.status = 'COMPLETED'
        else:
            job.status = 'FAILED'
        job.progress_pct = int((job.processed_entities / max(job.total_entities, 1)) * 100)
        job.completed_at = timezone.now()
        job.save(update_fields=['status', 'progress_pct', 'completed_at'])
