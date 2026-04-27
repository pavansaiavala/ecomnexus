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


def pull_products(tenant) -> list[dict]:
    """
    Pull all active products from Shopify.
    Paginates via Link header page_info cursors.
    Returns list of dicts: {shopify_id, title, sku, price_cents, inventory_quantity}.
    """
    token = TenantSettings.get(tenant, 'shopify_access_token', '')
    domain = TenantSettings.get(tenant, 'shopify_shop_domain', '')
    if not all([token, domain]):
        logger.debug('Shopify credentials not configured for tenant %s', tenant.id)
        return []

    headers = {'X-Shopify-Access-Token': token, 'Content-Type': 'application/json'}
    url = f'https://{domain}/admin/api/2024-01/products.json'
    params = {'status': 'active', 'limit': 250}
    results = []

    while url:
        try:
            r = requests.get(url, headers=headers, params=params, timeout=20)
            r.raise_for_status()
            data = r.json()
            for product in data.get('products', []):
                for variant in product.get('variants', []):
                    price_str = variant.get('price', '0') or '0'
                    try:
                        price_cents = int(float(price_str) * 100)
                    except (TypeError, ValueError):
                        price_cents = 0
                    results.append({
                        'shopify_id': str(product.get('id', '')),
                        'variant_id': str(variant.get('id', '')),
                        'title': product.get('title', ''),
                        'sku': variant.get('sku', ''),
                        'price_cents': price_cents,
                        'inventory_quantity': variant.get('inventory_quantity', 0),
                        'inventory_item_id': str(variant.get('inventory_item_id', '')),
                    })
            # Pagination via Link header
            link_header = r.headers.get('Link', '')
            next_url = None
            if 'rel="next"' in link_header:
                for part in link_header.split(','):
                    if 'rel="next"' in part:
                        next_url = part.strip().split(';')[0].strip('<> ')
                        break
            url = next_url
            params = {}  # page_info is embedded in the next_url
        except Exception as exc:
            logger.error('Shopify pull_products failed for tenant %s: %s', tenant.id, exc)
            break

    return results


def push_product(tenant, product_id: str, variant_id: str = None) -> dict:
    """
    Push a nexus Product to Shopify.
    If a ChannelSkuMapping exists: PUT to update the existing Shopify product.
    If no mapping: POST to create a new Shopify product, then create the mapping.
    Returns {'success': bool, 'shopify_id': str, 'error': str}.
    """
    from apps.nexus_marketplace.models import ChannelSkuMapping
    from apps.nexus_products.models import Product, ProductVariant

    token = TenantSettings.get(tenant, 'shopify_access_token', '')
    domain = TenantSettings.get(tenant, 'shopify_shop_domain', '')
    if not all([token, domain]):
        return {'success': False, 'shopify_id': '', 'error': 'Shopify credentials not configured'}

    try:
        product = Product.objects.get(pk=product_id, tenant=tenant)
    except Exception as exc:
        return {'success': False, 'shopify_id': '', 'error': f'Product not found: {exc}'}

    variant_obj = None
    if variant_id:
        try:
            variant_obj = ProductVariant.objects.get(pk=variant_id, tenant=tenant)
        except Exception:
            pass

    # Build Shopify payload
    price_rupees = str((variant_obj.price_paise if variant_obj else product.price_paise) / 100)
    variants_payload = []
    if variant_obj:
        variants_payload.append({
            'sku': variant_obj.sku,
            'price': price_rupees,
            'inventory_management': 'shopify',
        })
    else:
        for v in ProductVariant.objects.filter(product=product, tenant=tenant, is_deleted=False):
            variants_payload.append({
                'sku': v.sku,
                'price': str(v.price_paise / 100),
                'inventory_management': 'shopify',
            })

    shopify_payload = {
        'product': {
            'title': product.name,
            'status': 'active',
            'variants': variants_payload or [{'sku': getattr(product, 'sku', ''), 'price': price_rupees}],
        }
    }

    headers = {'X-Shopify-Access-Token': token, 'Content-Type': 'application/json'}

    # Check for existing mapping
    mapping = ChannelSkuMapping.objects.filter(
        tenant=tenant, product_id=product_id,
        variant_id=variant_id if variant_id else None,
        platform='SHOPIFY', is_active=True,
    ).first()

    try:
        if mapping and mapping.platform_listing_id:
            url = f'https://{domain}/admin/api/2024-01/products/{mapping.platform_listing_id}.json'
            r = requests.put(url, json=shopify_payload, headers=headers, timeout=20)
        else:
            url = f'https://{domain}/admin/api/2024-01/products.json'
            r = requests.post(url, json=shopify_payload, headers=headers, timeout=20)

        r.raise_for_status()
        shopify_product = r.json().get('product', {})
        shopify_id = str(shopify_product.get('id', ''))

        from django.utils import timezone
        if mapping:
            ChannelSkuMapping.objects.filter(pk=mapping.pk).update(
                platform_listing_id=shopify_id, last_synced_at=timezone.now()
            )
        else:
            ChannelSkuMapping.objects.update_or_create(
                tenant=tenant, product_id=product_id,
                variant_id=variant_id if variant_id else None,
                platform='SHOPIFY',
                defaults={
                    'platform_listing_id': shopify_id,
                    'platform_sku': variants_payload[0].get('sku', '') if variants_payload else '',
                    'is_active': True,
                    'sync_enabled': True,
                    'last_synced_at': timezone.now(),
                },
            )
        return {'success': True, 'shopify_id': shopify_id, 'error': ''}

    except Exception as exc:
        logger.error('Shopify push_product failed for product %s: %s', product_id, exc)
        return {'success': False, 'shopify_id': '', 'error': str(exc)[:300]}


def sync_products_bidirectional(tenant) -> dict:
    """
    Full bidirectional product sync with Shopify.
    1. Pull active Shopify products and update local price/stock where a mapping exists.
    2. Push local products that have sync_enabled=True Shopify mappings.
    Returns {'pushed': int, 'pulled': int, 'errors': list}.
    """
    from django.utils import timezone
    from apps.nexus_marketplace.models import ChannelSkuMapping

    errors = []
    pulled = 0
    pushed = 0

    # --- PULL: Shopify → local ---
    shopify_products = pull_products(tenant)
    for item in shopify_products:
        try:
            mapping = ChannelSkuMapping.objects.filter(
                tenant=tenant, platform='SHOPIFY',
                platform_listing_id=item['shopify_id'], is_active=True,
            ).first()
            if not mapping:
                continue
            # Update local variant price and stock if we have a variant linked
            if mapping.variant_id:
                from apps.nexus_products.models import ProductVariant
                ProductVariant.objects.filter(
                    pk=mapping.variant_id, tenant=tenant
                ).update(
                    price_paise=item['price_cents'],
                )
            ChannelSkuMapping.objects.filter(pk=mapping.pk).update(last_synced_at=timezone.now())
            pulled += 1
        except Exception as exc:
            logger.error('Shopify pull update failed for shopify_id %s: %s', item.get('shopify_id'), exc)
            errors.append({'direction': 'PULL', 'id': item.get('shopify_id'), 'error': str(exc)[:200]})

    # --- PUSH: local → Shopify ---
    mappings_to_push = ChannelSkuMapping.objects.filter(
        tenant=tenant, platform='SHOPIFY', is_active=True, sync_enabled=True,
    ).select_related('product', 'variant')

    for mapping in mappings_to_push:
        try:
            result = push_product(tenant, str(mapping.product_id), str(mapping.variant_id) if mapping.variant_id else None)
            if result['success']:
                pushed += 1
            else:
                errors.append({'direction': 'PUSH', 'product_id': str(mapping.product_id), 'error': result['error']})
        except Exception as exc:
            logger.error('Shopify push failed for product %s: %s', mapping.product_id, exc)
            errors.append({'direction': 'PUSH', 'product_id': str(mapping.product_id), 'error': str(exc)[:200]})

    return {'pushed': pushed, 'pulled': pulled, 'errors': errors}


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
