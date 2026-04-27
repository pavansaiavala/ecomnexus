"""
Flipkart Seller API integration.
Credentials in TenantSettings:
  flipkart_client_id      — OAuth2 client ID
  flipkart_client_secret  — OAuth2 client secret
  flipkart_seller_id      — Flipkart seller identifier
  flipkart_access_token   — cached OAuth2 access token
  flipkart_token_expiry   — Unix timestamp when access token expires
Auth: OAuth2 client_credentials → https://api.flipkart.com/oauth-service/oauth/token
Base URL: https://api.flipkart.com/sellers/
"""
import logging
import time

import requests
from apps.nexus_core.models import TenantSettings

logger = logging.getLogger(__name__)

_BASE_URL = 'https://api.flipkart.com/sellers'
_TOKEN_URL = 'https://api.flipkart.com/oauth-service/oauth/token'
_TOKEN_BUFFER_SECONDS = 300  # Refresh 5 minutes before expiry


def _get_access_token(tenant) -> str:
    """
    OAuth2 client_credentials flow.
    Caches token in TenantSettings as flipkart_access_token + flipkart_token_expiry.
    Returns empty string if credentials are not configured.
    """
    access_token = TenantSettings.get(tenant, 'flipkart_access_token', '')
    token_expiry = TenantSettings.get(tenant, 'flipkart_token_expiry', 0)

    now = int(time.time())
    if access_token and token_expiry and (int(token_expiry) - now) > _TOKEN_BUFFER_SECONDS:
        return access_token

    client_id = TenantSettings.get(tenant, 'flipkart_client_id', '')
    client_secret = TenantSettings.get(tenant, 'flipkart_client_secret', '')

    if not all([client_id, client_secret]):
        logger.warning(
            'Flipkart OAuth2 credentials not configured for tenant %s '
            '— set flipkart_client_id and flipkart_client_secret in TenantSettings',
            tenant.id,
        )
        return access_token  # Return stale token; let caller handle 401

    try:
        r = requests.post(
            _TOKEN_URL,
            params={'grant_type': 'client_credentials'},
            auth=(client_id, client_secret),
            headers={'Content-Type': 'application/x-www-form-urlencoded'},
            timeout=15,
        )
        r.raise_for_status()
        data = r.json()
        new_token = data.get('access_token', '')
        expires_in = int(data.get('expires_in', 3600))
        new_expiry = now + expires_in

        TenantSettings.set(tenant, 'flipkart_access_token', new_token, 'STRING')
        TenantSettings.set(tenant, 'flipkart_token_expiry', str(new_expiry), 'INTEGER')

        logger.info('Flipkart OAuth2 token refreshed for tenant %s (expires in %ds)', tenant.id, expires_in)
        return new_token

    except Exception as exc:
        logger.error('Flipkart token refresh failed for tenant %s: %s', tenant.id, exc)
        return access_token  # Return stale token


def _auth_headers(tenant) -> dict:
    token = _get_access_token(tenant)
    return {
        'Authorization': f'Bearer {token}',
        'Content-Type': 'application/json',
    }


def push_inventory(tenant, listing_id: str, qty: int) -> bool:
    """
    Set available quantity for a Flipkart listing.
    PUT /sellers/listings/{listing_id}/inventory
    Returns True on success, False on failure.
    """
    if not listing_id:
        return False
    try:
        url = f'{_BASE_URL}/listings/{listing_id}/inventory'
        payload = {'available': max(0, qty)}
        r = requests.put(url, json=payload, headers=_auth_headers(tenant), timeout=15)
        r.raise_for_status()
        from django.utils import timezone
        from apps.nexus_marketplace.models import ChannelSkuMapping
        ChannelSkuMapping.objects.filter(
            tenant=tenant, platform='FLIPKART', platform_listing_id=listing_id,
        ).update(last_synced_at=timezone.now())
        return True
    except Exception as exc:
        logger.error('Flipkart push_inventory failed for listing %s: %s', listing_id, exc)
        return False


def pull_listings(tenant) -> list[dict]:
    """
    GET /sellers/listings — retrieve all seller listings.
    Paginates using nextPageUrl if present.
    Returns list of dicts: {listing_id, sku, price, quantity, status}.
    """
    results = []
    url = f'{_BASE_URL}/listings'

    while url:
        try:
            r = requests.get(url, headers=_auth_headers(tenant), timeout=20)
            r.raise_for_status()
            data = r.json()
            for item in data.get('listingDTOs', data.get('listings', [])):
                # Normalize price to paise
                price_raw = item.get('price', item.get('mrp', 0)) or 0
                try:
                    price_paise = int(float(price_raw) * 100)
                except (TypeError, ValueError):
                    price_paise = 0

                results.append({
                    'listing_id': str(item.get('listingId', item.get('listing_id', ''))),
                    'sku': item.get('skuId', item.get('sku', '')),
                    'price': price_paise,
                    'quantity': int(item.get('quantity', item.get('stock', 0)) or 0),
                    'status': item.get('state', item.get('status', '')),
                })
            url = data.get('nextPageUrl') or data.get('next_page_url')
        except Exception as exc:
            logger.error('Flipkart pull_listings failed for tenant %s: %s', tenant.id, exc)
            break

    return results


def pull_orders(tenant) -> list[dict]:
    """
    GET /sellers/orders/list — retrieve recent Flipkart orders.
    Returns list of raw order dicts.
    """
    results = []
    url = f'{_BASE_URL}/orders/list'

    while url:
        try:
            r = requests.get(url, headers=_auth_headers(tenant), timeout=20)
            r.raise_for_status()
            data = r.json()
            orders = data.get('orderItems', data.get('orders', []))
            results.extend(orders)
            url = data.get('nextPageUrl') or data.get('next_page_url')
        except Exception as exc:
            logger.error('Flipkart pull_orders failed for tenant %s: %s', tenant.id, exc)
            break

    return results


def ping(tenant) -> tuple[bool, int, str]:
    """
    Ping Flipkart API by fetching the seller listings endpoint.
    Returns (reachable: bool, response_ms: int, error: str).
    """
    start = time.time()
    token = _get_access_token(tenant)
    if not token:
        return False, 0, 'Not configured'
    try:
        r = requests.get(
            f'{_BASE_URL}/listings',
            headers={'Authorization': f'Bearer {token}'},
            timeout=10,
        )
        ms = int((time.time() - start) * 1000)
        reachable = r.status_code in (200, 401, 403)
        error = '' if reachable else f'HTTP {r.status_code}'
        return reachable, ms, error
    except Exception as exc:
        ms = int((time.time() - start) * 1000)
        return False, ms, str(exc)[:200]


def sync_products_bidirectional(tenant) -> dict:
    """
    Full bidirectional product sync with Flipkart.
    1. Pull Flipkart listings → update local variant prices/stock where a mapping exists.
    2. Push local products with Flipkart mappings (sync_enabled=True) via push_inventory.
    Returns {'pushed': int, 'pulled': int, 'errors': list}.
    """
    from django.utils import timezone
    from apps.nexus_marketplace.models import ChannelSkuMapping

    errors = []
    pulled = 0
    pushed = 0

    # --- PULL: Flipkart → local ---
    listings = pull_listings(tenant)
    for listing in listings:
        try:
            mapping = ChannelSkuMapping.objects.filter(
                tenant=tenant,
                platform='FLIPKART',
                platform_listing_id=listing['listing_id'],
                is_active=True,
            ).first()
            if not mapping:
                continue
            if mapping.variant_id:
                from apps.nexus_products.models import ProductVariant
                ProductVariant.objects.filter(
                    pk=mapping.variant_id, tenant=tenant
                ).update(price_paise=listing['price'])
            ChannelSkuMapping.objects.filter(pk=mapping.pk).update(last_synced_at=timezone.now())
            pulled += 1
        except Exception as exc:
            logger.error(
                'Flipkart pull update failed for listing %s: %s',
                listing.get('listing_id'), exc,
            )
            errors.append({
                'direction': 'PULL',
                'listing_id': listing.get('listing_id'),
                'error': str(exc)[:200],
            })

    # --- PUSH: local → Flipkart ---
    mappings_to_push = ChannelSkuMapping.objects.filter(
        tenant=tenant, platform='FLIPKART', is_active=True, sync_enabled=True,
    ).select_related('variant', 'product')

    for mapping in mappings_to_push:
        try:
            qty = 0
            if mapping.variant_id:
                try:
                    from apps.nexus_products.models import ProductVariant
                    v = ProductVariant.objects.get(pk=mapping.variant_id, tenant=tenant)
                    qty = getattr(v, 'stock_qty', 0) or 0
                except Exception:
                    qty = 0

            success = push_inventory(tenant, mapping.platform_listing_id, qty)
            if success:
                pushed += 1
            else:
                errors.append({
                    'direction': 'PUSH',
                    'listing_id': mapping.platform_listing_id,
                    'error': 'push_inventory returned False',
                })
        except Exception as exc:
            logger.error('Flipkart push failed for mapping %s: %s', mapping.pk, exc)
            errors.append({
                'direction': 'PUSH',
                'mapping_id': str(mapping.pk),
                'error': str(exc)[:200],
            })

    return {'pushed': pushed, 'pulled': pulled, 'errors': errors}
