"""
SKU mapping service. Resolves channel SKU ↔ Nexus variant_id and vice versa.
"""
from __future__ import annotations

from typing import Dict, List, Optional
from uuid import UUID

from apps.nexus_channels.models import ChannelAdapterSkuMapping, ChannelConnection


class SKUMappingNotFound(Exception):
    pass


class SKUMapper:
    """
    Usage:
        mapper = SKUMapper(connection)
        variant_id = mapper.channel_to_nexus('B09XYZ123')
        channel_sku = mapper.nexus_to_channel(variant_uuid)
    """

    def __init__(self, connection: ChannelConnection):
        self.connection = connection

    def channel_to_nexus(self, channel_sku: str) -> UUID:
        try:
            mapping = ChannelAdapterSkuMapping.objects.get(
                connection=self.connection,
                channel_sku=channel_sku,
                is_active=True,
                is_deleted=False,
            )
        except ChannelAdapterSkuMapping.DoesNotExist:
            raise SKUMappingNotFound(
                f'No mapping for {channel_sku} on {self.connection}'
            )
        return mapping.nexus_variant_id

    def nexus_to_channel(self, variant_id: UUID) -> Optional[str]:
        mapping = ChannelAdapterSkuMapping.objects.filter(
            connection=self.connection,
            nexus_variant_id=variant_id,
            is_active=True,
            is_deleted=False,
        ).first()
        return mapping.channel_sku if mapping else None

    def resolve_many(self, channel_skus: List[str]) -> Dict[str, Optional[UUID]]:
        """Bulk lookup. Returns channel_sku → variant_id (or None if unmapped)."""
        mappings = ChannelAdapterSkuMapping.objects.filter(
            connection=self.connection,
            channel_sku__in=channel_skus,
            is_active=True,
            is_deleted=False,
        ).values_list('channel_sku', 'nexus_variant_id')
        found = dict(mappings)
        return {sku: found.get(sku) for sku in channel_skus}

    def unmapped_skus(self, channel_skus: List[str]) -> List[str]:
        """Return the subset that has no active mapping."""
        resolved = self.resolve_many(channel_skus)
        return [sku for sku, vid in resolved.items() if vid is None]
