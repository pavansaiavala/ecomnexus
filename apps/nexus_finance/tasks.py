import logging

from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def generate_invoice(self, order_id: str, tenant_id: str):
    """
    Generates a GST-compliant invoice for a confirmed order.
    1. Creates Invoice record in nexus_finance
    2. Calculates correct GST (CGST+SGST for intra-state, IGST for inter-state)
    """
    try:
        from django.core.cache import cache

        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant, TenantSettings
        from apps.nexus_finance.models import Invoice
        from apps.nexus_orders.models import Order

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        order = Order.objects.get(id=order_id)

        # Idempotent — skip if invoice already exists
        if Invoice.objects.filter(order_id=order.id, tenant=tenant).exists():
            logger.info("Invoice already exists for order %s", order_id)
            return

        seller_gstin = TenantSettings.get(tenant, 'seller_gstin', '') or ''

        # Generate invoice number: INV-{YYYY}-{MM}-{seq:06d}
        now = timezone.now()
        inv_seq_key = f"inv_seq:{tenant_id}:{now.year}:{now.month}"
        inv_seq = cache.incr(inv_seq_key)
        cache.expire(inv_seq_key, 60 * 60 * 24 * 40)
        invoice_number = f"INV-{now.year}-{now.month:02d}-{inv_seq:06d}"

        # Calculate GST per line item
        total_cgst = 0
        total_sgst = 0
        total_igst = 0
        line_items_data = []

        for item in order.line_items.filter(is_deleted=False):
            tax_rate = _get_tax_rate(tenant, item.hsn_code)

            if order.is_interstate:
                igst = int(item.line_total_paise * tax_rate / 100)
                cgst = sgst = 0
            else:
                cgst = int(item.line_total_paise * tax_rate / 200)
                sgst = cgst
                igst = 0

            total_cgst += cgst
            total_sgst += sgst
            total_igst += igst

            line_items_data.append({
                'name': item.product_name,
                'sku': item.sku,
                'hsn': item.hsn_code,
                'qty': item.quantity,
                'unit_price': item.unit_price_paise,
                'line_total': item.line_total_paise,
                'tax_rate': tax_rate,
                'cgst': cgst,
                'sgst': sgst,
                'igst': igst,
            })

        buyer_gstin = ''
        if isinstance(order.shipping_address, dict):
            buyer_gstin = order.shipping_address.get('gstin', '')

        Invoice.objects.create(
            tenant=tenant,
            order_id=order.id,
            number=invoice_number,
            gstin_seller=seller_gstin,
            gstin_buyer=buyer_gstin,
            line_items_json=line_items_data,
            subtotal_paise=order.subtotal_paise,
            cgst_paise=total_cgst,
            sgst_paise=total_sgst,
            igst_paise=total_igst,
            grand_total_paise=order.grand_total_paise,
        )

        logger.info("Invoice %s created for order %s", invoice_number, order.order_number)

    except Exception as exc:
        logger.exception("Error in generate_invoice for %s: %s", order_id, exc)
        raise self.retry(exc=exc, countdown=120)


def _get_tax_rate(tenant, hsn_code: str) -> int:
    """Returns GST rate % for a given HSN code. Default 18%."""
    if not hsn_code:
        return 18
    try:
        from apps.nexus_finance.models import TaxRule
        rule = TaxRule.objects.all_tenants().filter(
            tenant=tenant,
            hsn_code=hsn_code,
        ).first()
        if rule:
            return int(rule.intra_state_rate)
    except Exception:
        pass
    return 18
