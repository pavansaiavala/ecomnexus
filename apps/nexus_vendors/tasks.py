import logging
from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task
def compute_vendor_performance_ratings():
    """
    Celery Beat — nightly 02:30.
    Composite rating = on_time×0.40 + quality×0.30 + fill_rate×0.20 + communication×0.10
    Scores 0-5 scale. Updates Vendor.performance_rating.
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_core.managers import set_current_tenant
    from apps.nexus_vendors.models import GRN, PurchaseOrder, Vendor, VendorPerformanceRating
    from django.db.models import Avg
    from datetime import timedelta

    today = timezone.now().date()
    window_start = today - timedelta(days=90)  # 90-day rolling window

    for tenant in Tenant.objects.filter(is_active=True):
        set_current_tenant(tenant)
        for vendor in Vendor.objects.filter(tenant=tenant, is_active=True):
            try:
                pos = PurchaseOrder.objects.filter(
                    tenant=tenant, vendor=vendor,
                    status__in=['RECEIVED', 'CLOSED', 'INVOICED'],
                    confirmed_at__date__gte=window_start,
                )
                total_pos = pos.count()
                if total_pos == 0:
                    continue

                # On-time delivery: received_at <= expected_delivery_date
                on_time = pos.filter(
                    received_at__isnull=False,
                    expected_delivery_date__isnull=False,
                ).extra(where=["DATE(received_at) <= expected_delivery_date"]).count()
                on_time_rate = round(on_time / max(total_pos, 1) * 100, 2)

                # Quality: % of GRN lines accepted (not rejected)
                grns = GRN.objects.filter(tenant=tenant, purchase_order__vendor=vendor,
                                          status='COMPLETED', received_at__date__gte=window_start)
                total_received = total_rejected = 0
                for grn in grns:
                    for line in grn.line_items.all():
                        total_received += line.received_qty
                        total_rejected += line.rejected_qty
                quality_rate = round((1 - total_rejected / max(total_received, 1)) * 100, 2)

                # Fill rate: received_qty / ordered_qty across all PO lines
                from apps.nexus_vendors.models import PurchaseOrderLineItem
                po_lines = PurchaseOrderLineItem.objects.filter(
                    tenant=tenant, purchase_order__in=pos,
                )
                total_ordered = sum(li.ordered_qty for li in po_lines)
                total_received_lines = sum(li.received_qty for li in po_lines)
                fill_rate = round(total_received_lines / max(total_ordered, 1) * 100, 2)

                communication_score = 5.0  # Default; Phase 11 will derive from SLA tickets

                # Composite score (0-5 scale)
                composite = round((
                    (on_time_rate / 100 * 5) * 0.40 +
                    (quality_rate / 100 * 5) * 0.30 +
                    (fill_rate / 100 * 5)    * 0.20 +
                    communication_score       * 0.10
                ), 2)

                # Update vendor
                Vendor.objects.filter(pk=vendor.pk).update(
                    performance_rating=composite,
                    on_time_delivery_rate=on_time_rate,
                    quality_acceptance_rate=quality_rate,
                    fill_rate=fill_rate,
                    performance_rated_at=timezone.now(),
                )

                # Snapshot
                VendorPerformanceRating.objects.update_or_create(
                    tenant=tenant, vendor=vendor, rating_date=today,
                    defaults=dict(
                        composite_score=composite, on_time_rate=on_time_rate,
                        quality_rate=quality_rate, fill_rate=fill_rate,
                        communication_score=communication_score, pos_evaluated=total_pos,
                    ),
                )
            except Exception:
                logger.exception('compute_vendor_performance_ratings: error for vendor %s', vendor.id)

    logger.info('compute_vendor_performance_ratings: complete for %s', today)


@shared_task(bind=True, max_retries=3)
def create_auto_po_from_reorder(self, tenant_id: str, rule_id: str, reorder_qty: int):
    """
    Replaces the Phase 4 stub create_auto_po_stub.
    Creates a real PurchaseOrder from a ReorderRule trigger.
    """
    try:
        from apps.nexus_core.models import Tenant
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_inventory.models import ReorderRule
        from apps.nexus_vendors.models import Vendor
        from apps.nexus_vendors.services.po_service import POService

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
        rule   = ReorderRule.objects.get(id=rule_id, tenant=tenant)

        if not rule.preferred_vendor_id:
            logger.warning('create_auto_po: no preferred vendor for rule %s', rule_id)
            return

        vendor = Vendor.objects.get(id=rule.preferred_vendor_id, tenant=tenant)
        if vendor.kyc_status != 'APPROVED':
            logger.warning('create_auto_po: vendor %s is not KYC approved', vendor.code)
            return

        line_items = [{
            'product_id':    str(rule.product_id),
            'variant_id':    str(rule.variant_id) if rule.variant_id else None,
            'sku':           rule.product.sku,
            'qty':           reorder_qty,
            'unit_cost_paise': 0,  # Will be filled from VendorProduct or manually
            'hsn_code':      rule.product.hsn_code,
        }]
        po = POService.create_po(
            tenant=tenant, vendor=vendor, line_items=line_items,
            warehouse_id=rule.warehouse_id,
            auto_generated=True, reorder_rule_id=str(rule_id),
        )
        logger.info('Auto PO %s created from rule %s (vendor=%s qty=%d)',
                    po.po_number, rule_id, vendor.code, reorder_qty)
    except Exception as exc:
        logger.exception('create_auto_po_from_reorder failed for rule %s: %s', rule_id, exc)
        raise self.retry(exc=exc, countdown=120)
