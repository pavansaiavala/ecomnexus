"""
Adapter factory registry.

Maps channel codes to adapter classes. All adapters implement AbstractChannelAdapter.
"""
from __future__ import annotations

from typing import Optional, Type

from apps.nexus_channels.adapters.base import AbstractChannelAdapter

# Lazy imports to avoid circular dependencies
_ADAPTER_REGISTRY: dict[str, Type[AbstractChannelAdapter]] = {}


def _load_registry():
    """Lazy-load adapter classes."""
    global _ADAPTER_REGISTRY
    if _ADAPTER_REGISTRY:
        return _ADAPTER_REGISTRY

    from apps.nexus_channels.adapters.amazon_spapi import AmazonSPAPIAdapter
    from apps.nexus_channels.adapters.shopify import ShopifyAdapter
    from apps.nexus_channels.adapters.whatsapp import WhatsAppAdapter
    from apps.nexus_channels.adapters.ebay import EbayAdapter
    from apps.nexus_channels.adapters.flipkart import FlipkartAdapter
    from apps.nexus_channels.adapters.jiomart import JioMartAdapter
    from apps.nexus_channels.adapters.meesho import MeeshoAdapter
    from apps.nexus_channels.adapters.myntra import MyntraAdapter
    from apps.nexus_channels.adapters.wix import WixAdapter
    from apps.nexus_channels.adapters.dukaan import DukaanAdapter
    from apps.nexus_channels.adapters.hostinger import HostingerAdapter
    from apps.nexus_channels.adapters.facebook import FacebookAdapter
    from apps.nexus_channels.adapters.instagram import InstagramAdapter
    from apps.nexus_channels.adapters.stubs import (
        SnapdealAdapter,
        WebflowAdapter,
        WooCommerceAdapter,
    )

    _ADAPTER_REGISTRY = {
        'AMAZON_SELLER': AmazonSPAPIAdapter,
        'AMAZON_FBA': AmazonSPAPIAdapter,
        'SHOPIFY': ShopifyAdapter,
        'WOOCOMMERCE': WooCommerceAdapter,
        'FLIPKART': FlipkartAdapter,
        'MEESHO': MeeshoAdapter,
        'MYNTRA': MyntraAdapter,
        'JIOMART': JioMartAdapter,
        'SNAPDEAL': SnapdealAdapter,
        'WIX': WixAdapter,
        'WEBFLOW': WebflowAdapter,
        'EBAY': EbayAdapter,
        'FACEBOOK': FacebookAdapter,
        'INSTAGRAM': InstagramAdapter,
        'WHATSAPP': WhatsAppAdapter,
        'DUKAAN': DukaanAdapter,
        'HOSTINGER': HostingerAdapter,
    }
    return _ADAPTER_REGISTRY


def get_adapter(channel_code: str) -> Optional[Type[AbstractChannelAdapter]]:
    """Get adapter class for a channel code."""
    registry = _load_registry()
    return registry.get(channel_code.upper())


def list_adapters() -> dict[str, str]:
    """List all registered adapters with their status."""
    registry = _load_registry()
    result = {}
    for code, cls in registry.items():
        is_stub = cls.__module__.endswith('.stubs')
        result[code] = 'stub' if is_stub else 'implemented'
    return result
