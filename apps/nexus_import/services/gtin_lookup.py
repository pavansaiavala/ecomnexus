"""
GTIN / barcode lookup service.

Tries Open Food Facts first, falls back to UPC Item DB.
Returns a normalised dict or None if nothing is found.
Maintains a simple in-process cache so the same GTIN is only fetched once
per worker lifetime.
"""
import logging

import requests

logger = logging.getLogger(__name__)

_CACHE: dict[str, dict | None] = {}

_TIMEOUT = 5  # seconds per external request


def lookup_gtin(gtin: str) -> dict | None:
    """
    Look up product data for *gtin*.

    Returns a dict with keys:
        name, brand, description, category, images, weight, barcode
    Returns None if the barcode is unknown.
    """
    gtin = gtin.strip()
    if not gtin:
        return None

    if gtin in _CACHE:
        return _CACHE[gtin]

    result = _try_open_food_facts(gtin) or _try_upc_item_db(gtin)
    _CACHE[gtin] = result
    return result


# ---------------------------------------------------------------------------
# Private helpers
# ---------------------------------------------------------------------------

def _try_open_food_facts(gtin: str) -> dict | None:
    url = f"https://world.openfoodfacts.org/api/v0/product/{gtin}.json"
    try:
        resp = requests.get(url, timeout=_TIMEOUT)
        if resp.status_code != 200:
            return None
        data = resp.json()
        if data.get('status') != 1:
            return None
        product = data.get('product', {})
        name = (
            product.get('product_name')
            or product.get('product_name_en')
            or ''
        ).strip()
        if not name:
            return None
        images: list[str] = []
        if product.get('image_url'):
            images.append(product['image_url'])
        return {
            'name': name,
            'brand': (product.get('brands') or '').split(',')[0].strip(),
            'description': (product.get('ingredients_text') or '').strip(),
            'category': (product.get('categories') or '').split(',')[0].strip(),
            'images': images,
            'weight': (product.get('quantity') or '').strip(),
            'barcode': gtin,
        }
    except Exception:
        logger.debug("Open Food Facts lookup failed for GTIN %s", gtin, exc_info=True)
        return None


def _try_upc_item_db(gtin: str) -> dict | None:
    url = "https://api.upcitemdb.com/prod/trial/lookup"
    try:
        resp = requests.get(url, params={'upc': gtin}, timeout=_TIMEOUT)
        if resp.status_code != 200:
            return None
        data = resp.json()
        items = data.get('items') or []
        if not items:
            return None
        item = items[0]
        name = (item.get('title') or '').strip()
        if not name:
            return None
        images = list(item.get('images') or [])
        return {
            'name': name,
            'brand': (item.get('brand') or '').strip(),
            'description': (item.get('description') or '').strip(),
            'category': (item.get('category') or '').strip(),
            'images': images,
            'weight': '',
            'barcode': gtin,
        }
    except Exception:
        logger.debug("UPC Item DB lookup failed for GTIN %s", gtin, exc_info=True)
        return None
