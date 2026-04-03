"""
PluginRegistry — checks active plugins for the current tenant.

Used by:
- IsPluginActive permission class (view-level enforcement)
- PluginRegistryMiddleware (global request-level enforcement, optional)
- Plugin app code to check if a sibling plugin is active
"""

import logging

from django.core.cache import cache

logger = logging.getLogger(__name__)

PLUGIN_CACHE_TTL = 300  # 5 minutes


class PluginRegistry:
    """
    Central registry for checking plugin activation per tenant.
    Results are cached in Redis for performance.
    """

    @classmethod
    def is_active(cls, tenant, plugin_name: str) -> bool:
        """Check if a plugin is active for the given tenant."""
        if not tenant:
            return False

        cache_key = f"plugin:{tenant.id}:{plugin_name}"
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

        from apps.nexus_core.models import PluginConfig
        active = PluginConfig.objects.filter(
            tenant=tenant,
            plugin_name=plugin_name,
            is_active=True,
            is_deleted=False,
        ).exists()

        cache.set(cache_key, active, PLUGIN_CACHE_TTL)
        return active

    @classmethod
    def get_active_plugins(cls, tenant) -> list[str]:
        """Return list of active plugin names for a tenant."""
        if not tenant:
            return []

        cache_key = f"plugins_active:{tenant.id}"
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

        from apps.nexus_core.models import PluginConfig
        plugins = list(
            PluginConfig.objects.filter(
                tenant=tenant, is_active=True, is_deleted=False,
            ).values_list('plugin_name', flat=True)
        )

        cache.set(cache_key, plugins, PLUGIN_CACHE_TTL)
        return plugins

    @classmethod
    def invalidate_cache(cls, tenant):
        """Call when plugin activation changes."""
        cache.delete(f"plugins_active:{tenant.id}")
        from apps.nexus_core.models import PluginConfig
        for choice in PluginConfig.PLUGIN_CHOICES:
            cache.delete(f"plugin:{tenant.id}:{choice[0]}")
