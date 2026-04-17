"""
RAG indexing helpers — build text documents for ChromaDB from Django model instances.
Called by Celery tasks after create/update of Orders, Products, Tickets.
"""
import logging

logger = logging.getLogger(__name__)


def index_order(order) -> None:
    """Index an Order into ChromaDB 'orders' collection for this tenant."""
    from apps.nexus_zeron.services.rag import index_documents

    tenant_id = str(order.tenant_id)
    addr = order.shipping_address or {}
    text = (
        f"Order {order.order_number} — Status: {order.status} — "
        f"Channel: {order.channel} — Total: ₹{order.grand_total_paise / 100:.2f} — "
        f"Customer: {getattr(order.customer, 'name', '')} — "
        f"City: {addr.get('city', '')} — "
        f"Payment: {order.payment_method} — COD: {order.is_cod}"
    )
    try:
        index_documents(
            tenant_id,
            'orders',
            [
                {
                    'id': str(order.id),
                    'text': text,
                    'metadata': {
                        'type': 'order',
                        'status': order.status,
                        'channel': str(order.channel),
                        'order_number': order.order_number,
                    },
                }
            ],
        )
    except Exception:
        logger.exception('RAG: failed to index order %s', order.id)


def index_product(product) -> None:
    """Index a Product into ChromaDB 'products' collection."""
    from apps.nexus_zeron.services.rag import index_documents

    tenant_id = str(product.tenant_id)
    text = (
        f"Product {product.name} — SKU: {product.sku} — "
        f"Category: {getattr(product, 'category', '')} — "
        f"Brand: {getattr(product, 'brand', '')} — "
        f"Description: {(getattr(product, 'description', '') or '')[:200]}"
    )
    try:
        index_documents(
            tenant_id,
            'products',
            [
                {
                    'id': str(product.id),
                    'text': text,
                    'metadata': {
                        'type': 'product',
                        'sku': product.sku,
                        'name': product.name,
                    },
                }
            ],
        )
    except Exception:
        logger.exception('RAG: failed to index product %s', product.id)


def index_ticket(ticket) -> None:
    """Index a Ticket into ChromaDB 'tickets' collection."""
    from apps.nexus_zeron.services.rag import index_documents

    tenant_id = str(ticket.tenant_id)
    text = (
        f"Ticket {ticket.type} — Status: {ticket.status} — "
        f"Priority: {ticket.priority} — "
        f"AI Verdict: {ticket.ai_verdict} — "
        f"Reference: {ticket.reference_id}"
    )
    try:
        index_documents(
            tenant_id,
            'tickets',
            [
                {
                    'id': str(ticket.id),
                    'text': text,
                    'metadata': {
                        'type': 'ticket',
                        'ticket_type': ticket.type,
                        'status': ticket.status,
                        'priority': ticket.priority,
                    },
                }
            ],
        )
    except Exception:
        logger.exception('RAG: failed to index ticket %s', ticket.id)
