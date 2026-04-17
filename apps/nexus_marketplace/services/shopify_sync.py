"""
Shopify inventory sync using Shopify REST API.
Pushes qty to Shopify inventory_item locations via:
  PUT /admin/api/2024-01/inventory_levels/set.json
Credentials: TenantSettings 'shopify_access_token', 'shopify_shop_domain', 'shopify_location_id'
"""
import logging
import requests
from apps.nexus_core.models import TenantSettings

logger = logging.getLogger(__name__)


def push_inventory(tenant, product_id: str, variant_id: str, qty: int) -> bool:
    """Push inventory quantity for a product/variant to Shopify."""
    from apps.nexus_marketplace.models import ChannelSkuMapping
    token = TenantSettings.get(tenant, 'shopify_access_token', '')
    domain = TenantSettings.get(tenant, 'shopify_shop_domain', '')
    location_id = TenantSettings.get(tenant, 'shopify_location_id', '')
    if not all([token, domain, location_id]):
        logger.debug('Shopify credentials not configured for tenant %s', tenant.id)
        return False

    mapping = ChannelSkuMapping.objects.filter(
        tenant=tenant, product_id=product_id, variant_id=variant_id,
        platform='SHOPIFY', is_active=True, sync_enabled=True,
    ).first()
    if not mapping:
        return False

    url = f'https://{domain}/admin/api/2024-01/inventory_levels/set.json'
    headers = {'X-Shopify-Access-Token': token, 'Content-Type': 'application/json'}
    payload = {
        'location_id': location_id,
        'inventory_item_id': mapping.platform_listing_id,
        'available': max(0, qty),
    }
    try:
        r = requests.post(url, json=payload, headers=headers, timeout=15)
        r.raise_for_status()
        from django.utils import timezone
        ChannelSkuMapping.objects.filter(pk=mapping.pk).update(last_synced_at=timezone.now())
        return True
    except Exception as exc:
        logger.error('Shopify inventory push failed for %s: %s', product_id, exc)
        return False


def ping(tenant) -> tuple[bool, int, str]:
    """Ping Shopify API. Returns (reachable, response_ms, error)."""
    import time
    token = TenantSettings.get(tenant, 'shopify_access_token', '')
    domain = TenantSettings.get(tenant, 'shopify_shop_domain', '')
    if not all([token, domain]):
        return False, 0, 'Not configured'
    start = time.time()
    try:
        r = requests.get(
            f'https://{domain}/admin/api/2024-01/shop.json',
            headers={'X-Shopify-Access-Token': token}, timeout=10
        )
        ms = int((time.time() - start) * 1000)
        return r.status_code == 200, ms, '' if r.status_code == 200 else f'HTTP {r.status_code}'
    except Exception as e:
        ms = int((time.time() - start) * 1000)
        return False, ms, str(e)[:200]
