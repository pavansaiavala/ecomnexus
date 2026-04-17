"""
GlobalSearch — PostgreSQL full-text search across Orders, Products, Customers, Shipments.
Uses Django SearchVector + SearchQuery for GIN-indexed full-text search.
"""
from django.contrib.postgres.search import SearchQuery, SearchRank, SearchVector
from django.db.models import F, Value
import logging

logger = logging.getLogger(__name__)


def global_search(tenant, query: str, limit: int = 20) -> dict:
    """
    Full-text search across 4 entity types.
    Returns: {"results": [...], "total": N}
    Each result: {"type": "ORDER|PRODUCT|CUSTOMER|SHIPMENT", "id": "...", "label": "...", "url": "..."}
    """
    if not query or len(query.strip()) < 2:
        return {'results': [], 'total': 0}

    q     = SearchQuery(query, search_type='websearch')
    results = []

    # Orders
    try:
        from apps.nexus_orders.models import Order
        vector = SearchVector('order_number', weight='A') + SearchVector('shipping_address', weight='C')
        orders = (
            Order.objects.filter(tenant=tenant, is_deleted=False)
                 .annotate(rank=SearchRank(vector, q))
                 .filter(rank__gt=0.01)
                 .order_by('-rank')[:limit // 4]
        )
        for o in orders:
            results.append({'type': 'ORDER', 'id': str(o.id), 'label': f'{o.order_number} — {o.status}',
                            'url': f'/orders/{o.id}/', 'rank': float(o.rank)})
    except Exception:
        pass

    # Products
    try:
        from apps.nexus_products.models import Product
        vector = SearchVector('name', weight='A') + SearchVector('sku', weight='A') + SearchVector('description', weight='C')
        products = (
            Product.objects.filter(tenant=tenant, is_deleted=False)
                   .annotate(rank=SearchRank(vector, q))
                   .filter(rank__gt=0.01)
                   .order_by('-rank')[:limit // 4]
        )
        for p in products:
            results.append({'type': 'PRODUCT', 'id': str(p.id), 'label': f'{p.name} ({p.sku})',
                            'url': f'/products/{p.id}/', 'rank': float(p.rank)})
    except Exception:
        pass

    # Customers
    try:
        from apps.nexus_customers.models import Customer
        vector = SearchVector('name', weight='A') + SearchVector('phone', weight='A') + SearchVector('email', weight='B')
        customers = (
            Customer.objects.filter(tenant=tenant, is_deleted=False)
                    .annotate(rank=SearchRank(vector, q))
                    .filter(rank__gt=0.01)
                    .order_by('-rank')[:limit // 4]
        )
        for c in customers:
            results.append({'type': 'CUSTOMER', 'id': str(c.id), 'label': f'{c.name} ({c.phone})',
                            'url': f'/customers/{c.id}/', 'rank': float(c.rank)})
    except Exception:
        pass

    # Shipments (by AWB)
    try:
        from apps.nexus_logistics.models import Shipment
        vector = SearchVector('awb', weight='A')
        shipments = (
            Shipment.objects.filter(tenant=tenant, is_deleted=False)
                    .annotate(rank=SearchRank(vector, q))
                    .filter(rank__gt=0.01)
                    .order_by('-rank')[:limit // 4]
        )
        for s in shipments:
            results.append({'type': 'SHIPMENT', 'id': str(s.id), 'label': f'AWB {s.awb} — {s.status}',
                            'url': f'/shipments/{s.id}/', 'rank': float(s.rank)})
    except Exception:
        pass

    # Sort all results by rank descending
    results.sort(key=lambda x: x.get('rank', 0), reverse=True)
    return {'results': results[:limit], 'total': len(results)}
