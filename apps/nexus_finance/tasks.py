import logging
from datetime import timedelta
from typing import Any, Dict, Optional

from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


# Per-tenant cap for the nightly AI classifier. 500 SKUs * ~400 output tokens
# per call is a comfortable upper bound for the GROWTH plan's monthly budget
# (see apps.nexus_zeron.services.budget). Adjust via settings if ever needed.
HSN_NIGHTLY_MAX_PRODUCTS_PER_TENANT = 500


# ─── IRN retry policy (Phase 2.7 hardening) ─────────────────────────
# Exponential backoff schedule (in seconds), capped at 30 min.
#   attempt 0 → 60s, 1 → 120, 2 → 240, 3 → 480, 4 → 960, 5+ → 1800 (cap)
IRN_RETRY_BACKOFF_SCHEDULE = [60, 120, 240, 480, 960, 1800]
IRN_RETRY_CAP_SECONDS = 1800
# After this many hours in PENDING_IRN, give up and mark FAILED.
IRN_FAIL_AFTER_HOURS = 48


def _irn_countdown_for_attempt(attempt: int) -> int:
    """Return the countdown (seconds) for this retry attempt."""
    if attempt < 0:
        attempt = 0
    if attempt < len(IRN_RETRY_BACKOFF_SCHEDULE):
        return IRN_RETRY_BACKOFF_SCHEDULE[attempt]
    return IRN_RETRY_CAP_SECONDS


@shared_task(bind=True, max_retries=20)
def retry_irn_submission(self, tenant_id: str, invoice_id: str):
    """
    Celery retry task: re-submit an invoice to GSTN IRP after failure.
    Triggered by IRPService._queue_retry() when IRP call fails.

    Retry policy:
      * exponential backoff 60s → 120 → 240 → 480 → 960 → 1800s (cap)
      * if the invoice has been stuck in PENDING_IRN for
        ``IRN_FAIL_AFTER_HOURS`` hours, mark it FAILED and raise a
        SecurityAlert for ops.
    """
    try:
        from apps.nexus_core.models import SecurityAlert, Tenant
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_finance.models import Invoice
        from apps.nexus_finance.services.irp_service import IRPService

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        invoice = Invoice.objects.get(id=invoice_id, tenant=tenant)

        if invoice.irn:
            logger.info("IRN already exists for invoice %s — skipping retry", invoice_id)
            return

        # Give-up window: once the invoice has been pending > 48h, stop
        # retrying and alert ops so the exception doesn't keep queueing.
        if invoice.irn_status == 'PENDING_IRN':
            age = timezone.now() - invoice.updated_at
            if age.total_seconds() >= IRN_FAIL_AFTER_HOURS * 3600:
                Invoice.objects.filter(pk=invoice.pk).update(
                    irn_status='FAILED',
                    updated_at=timezone.now(),
                )
                try:
                    SecurityAlert.objects.create(
                        tenant=tenant,
                        alert_type='UNKNOWN',
                        severity='HIGH',
                        details={
                            'kind': 'IRN_SUBMISSION_FAILED_TERMINAL',
                            'invoice_id': str(invoice.id),
                            'invoice_number': invoice.number,
                            'hours_pending': int(age.total_seconds() / 3600),
                            'message': (
                                f'Invoice {invoice.number} remained PENDING_IRN '
                                f'for {IRN_FAIL_AFTER_HOURS}h; marked FAILED.'
                            ),
                        },
                    )
                except Exception:
                    logger.exception(
                        'Failed to raise SecurityAlert for IRN failure on %s',
                        invoice_id,
                    )
                logger.error(
                    'IRN submission gave up for invoice %s after %dh',
                    invoice_id, IRN_FAIL_AFTER_HOURS,
                )
                return

        svc = IRPService(tenant=tenant)
        result = svc.submit_invoice(invoice)

        if result.success:
            logger.info("IRN retry succeeded for invoice %s: %s", invoice_id, result.irn)
        else:
            logger.warning("IRN retry failed for invoice %s: %s", invoice_id, result.error_message)
            raise ValueError(result.error_message)

    except Exception as exc:
        logger.exception("retry_irn_submission failed for invoice %s: %s", invoice_id, exc)
        countdown = _irn_countdown_for_attempt(self.request.retries)
        raise self.retry(exc=exc, countdown=countdown)


@shared_task
def reconcile_irn_status():
    """
    Celery Beat — nightly. For every invoice stuck in PENDING_IRN for
    more than 1 hour, call the IRP ``/get-invoice/{irn}`` endpoint to
    pick up any submissions the GSTN side accepted but whose response
    we missed due to an our-side outage.

    Also re-queues a retry for any invoice still without an IRN that's
    younger than the 48h give-up window.
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_core.managers import set_current_tenant
    from apps.nexus_finance.models import Invoice
    from apps.nexus_finance.services.irp_service import IRPService

    cutoff = timezone.now() - timedelta(hours=1)
    give_up = timezone.now() - timedelta(hours=IRN_FAIL_AFTER_HOURS)

    reconciled = 0
    requeued = 0
    failed_out = 0

    for tenant in Tenant.objects.filter(is_active=True):
        set_current_tenant(tenant)
        pending = Invoice.objects.filter(
            tenant=tenant,
            irn_status='PENDING_IRN',
            is_deleted=False,
            updated_at__lte=cutoff,
        )
        svc = IRPService(tenant=tenant)

        for invoice in pending.iterator():
            # (a) Give-up window — mark FAILED.
            if invoice.updated_at <= give_up:
                Invoice.objects.filter(pk=invoice.pk).update(
                    irn_status='FAILED',
                    updated_at=timezone.now(),
                )
                failed_out += 1
                continue

            # (b) Ask GSTN whether it already has the IRN on its side.
            try:
                fetched = _try_fetch_irn_from_gstn(svc, invoice)
            except Exception:
                logger.exception(
                    'reconcile_irn_status: fetch failed for invoice %s',
                    invoice.id,
                )
                fetched = None

            if fetched and fetched.get('irn'):
                Invoice.objects.filter(pk=invoice.pk).update(
                    irn=fetched['irn'],
                    ack_no=fetched.get('ack_no', ''),
                    ack_date=fetched.get('ack_date', ''),
                    signed_qr_code=fetched.get('signed_qr_code', ''),
                    signed_invoice=fetched.get('signed_invoice', ''),
                    irn_status='GENERATED',
                    updated_at=timezone.now(),
                )
                reconciled += 1
                continue

            # (c) Still pending → re-queue a retry with fresh backoff.
            try:
                retry_irn_submission.apply_async(
                    args=[str(tenant.id), str(invoice.id)],
                    countdown=IRN_RETRY_BACKOFF_SCHEDULE[0],
                )
                requeued += 1
            except Exception:
                logger.exception(
                    'reconcile_irn_status: failed to requeue retry for %s',
                    invoice.id,
                )

    logger.info(
        'reconcile_irn_status: reconciled=%d requeued=%d failed=%d',
        reconciled, requeued, failed_out,
    )
    return {'reconciled': reconciled, 'requeued': requeued, 'failed': failed_out}


def _try_fetch_irn_from_gstn(svc, invoice) -> Optional[Dict[str, Any]]:
    """
    Query the IRP ``/get-invoice/{irn}`` endpoint to discover a
    previously-submitted IRN. GSTN's IRN is SHA256(seller_gstin || doc_no
    || doc_date); in sandbox the simulator returns that same value.

    Returns a dict compatible with Invoice fields, or None if nothing found.
    """
    import hashlib

    seller_gstin = invoice.gstin_seller or ''
    doc_no = invoice.number
    doc_dt = invoice.created_at.strftime('%d/%m/%Y') if invoice.created_at else ''
    if not seller_gstin or not doc_no:
        return None

    irn_hash = hashlib.sha256(f"{seller_gstin}{doc_no}{doc_dt}".encode()).hexdigest()

    # Sandbox: the deterministic hash is also what _sandbox_response would
    # have produced, so just confirm that and short-circuit.
    if not svc.is_production:
        return {
            'irn': irn_hash,
            'ack_no': '',
            'ack_date': '',
            'signed_qr_code': '',
            'signed_invoice': '',
        }

    # Production: call the real get-invoice endpoint. We intentionally
    # swallow transport errors here — the retry task will pick up again.
    try:
        import requests
        token = svc._get_auth_token()  # noqa: SLF001
        url = f"{svc.base_url}/eicore/v1.03/Invoice/irn/{irn_hash}"
        creds = svc._get_gstn_credentials()  # noqa: SLF001
        headers = {
            'client_id': creds.get('client_id', ''),
            'client_secret': creds.get('client_secret', ''),
            'gstin': creds.get('gstin', ''),
            'user_name': creds.get('username', ''),
            'AuthToken': token,
        }
        resp = requests.get(url, headers=headers, timeout=20)
        if resp.status_code != 200:
            return None
        data = resp.json() or {}
        info = data.get('InfoDtls') or data
        if isinstance(info, list) and info:
            info = info[0]
        if not info.get('Irn'):
            return None
        return {
            'irn': info.get('Irn', ''),
            'ack_no': str(info.get('AckNo', '')),
            'ack_date': str(info.get('AckDt', '')),
            'signed_qr_code': info.get('SignedQRCode', ''),
            'signed_invoice': info.get('SignedInvoice', ''),
        }
    except Exception:
        return None


@shared_task(bind=True, max_retries=3)
def generate_ewaybill(self, tenant_id: str, shipment_id: str, invoice_id: str):
    """
    Celery task: generate e-waybill for an interstate shipment > ₹50,000.
    """
    try:
        from apps.nexus_core.models import Tenant
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_finance.models import Invoice
        from apps.nexus_logistics.models import Shipment
        from apps.nexus_finance.services.ewaybill_service import EWaybillService

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        shipment = Shipment.objects.get(id=shipment_id, tenant=tenant)
        invoice = Invoice.objects.get(id=invoice_id, tenant=tenant)

        if shipment.ewb_number:
            logger.info("EWB already generated for shipment %s — skipping", shipment_id)
            return

        svc = EWaybillService(tenant=tenant)

        if not svc.is_required(shipment.order, invoice):
            shipment.ewb_status = 'NOT_REQUIRED'
            shipment.save(update_fields=['ewb_status', 'updated_at'])
            logger.info("EWB not required for shipment %s", shipment_id)
            return

        result = svc.generate_ewb(shipment, shipment.order, invoice)

        if result.success:
            logger.info("EWB generated for shipment %s: %s", shipment_id, result.ewb_number)
        else:
            logger.warning("EWB generation failed for shipment %s: %s", shipment_id, result.error_message)
            raise ValueError(result.error_message)

    except Exception as exc:
        logger.exception("generate_ewaybill failed for shipment %s: %s", shipment_id, exc)
        raise self.retry(exc=exc, countdown=120)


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
        # REPLACE THIS:
        # inv_seq_key = f"inv_seq:{tenant_id}:{now.year}:{now.month}"
        # if cache.get(inv_seq_key) is None:
        #     cache.set(inv_seq_key, 0, timeout=60 * 60 * 24 * 40)
        # inv_seq = cache.incr(inv_seq_key)
        # invoice_number = f"INV-{now.year}-{now.month:02d}-{inv_seq:06d}"

        # WITH THIS (uses Phase 2 atomic DB counter):
        from apps.nexus_core.models import InvoiceCounter
        from django.db import transaction
        with transaction.atomic():
            inv_seq = InvoiceCounter.next_number(tenant, year=now.year, month=now.month)
        invoice_number = f"INV-{now.year}-{now.month:02d}-{inv_seq:06d}"

        # Calculate GST per line item
        total_cgst = 0
        total_sgst = 0
        total_igst = 0
        line_items_data = []

        for item in order.line_items.filter(is_deleted=False):
            # Try the new Tax Engine v2 first. If it returns a TaxQuote we use
            # it; otherwise fall through to the legacy _get_tax_rate path.
            cgst = sgst = igst = 0
            tax_rate = 0
            quote = _compute_tax_via_new_engine(tenant, order, item)
            if quote is not None:
                for comp in quote.components:
                    if comp.name == 'CGST':
                        cgst = comp.amount_paise
                    elif comp.name == 'SGST':
                        sgst = comp.amount_paise
                    elif comp.name == 'IGST':
                        igst = comp.amount_paise
                # Derive effective rate for reporting (cgst+sgst OR igst)
                tax_rate = sum(int(c.rate_percent) for c in quote.components
                               if c.name in ('CGST', 'IGST'))

            if quote is None:
                # Legacy fallback — keeps invoicing working for tenants
                # without seeded GSTRule rows yet
                tax_rate = _get_tax_rate(tenant, item.hsn_code)
                if order.is_interstate:
                    igst = int(item.line_total_paise * tax_rate / 100)
                else:
                    cgst = int(item.line_total_paise * tax_rate / 200)
                    sgst = cgst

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
                'tax_source': 'NEW_ENGINE' if quote is not None else 'LEGACY',
            })

        buyer_gstin = ''
        if isinstance(order.shipping_address, dict):
            buyer_gstin = order.shipping_address.get('gstin', '')

        invoice = Invoice.objects.create(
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
            is_interstate=order.is_interstate,
            discount_paise=order.discount_paise,
            shipping_paise=order.shipping_paise,
        )

        # Generate PDF and upload
        try:
            pdf_bytes = _generate_invoice_pdf(invoice, order, line_items_data)
            pdf_url = _upload_invoice_pdf(tenant, invoice_number, pdf_bytes)
            if pdf_url:
                invoice.pdf_url = pdf_url
                invoice.save(update_fields=['pdf_url'])
                logger.info("Invoice %s PDF uploaded: %s", invoice_number, pdf_url)
        except Exception as pdf_exc:
            logger.error("Invoice PDF generation failed for %s: %s", invoice_number, pdf_exc)

        logger.info("Invoice %s created for order %s", invoice_number, order.order_number)

        # Submit to GSTN IRP for e-invoice (FIN-008)
        try:
            from apps.nexus_finance.services.irp_service import IRPService
            irp_svc = IRPService(tenant=tenant)
            if irp_svc.is_applicable():
                irp_result = irp_svc.submit_invoice(invoice)
                if irp_result.success:
                    logger.info("IRN generated for invoice %s: %s", invoice_number, irp_result.irn)
                else:
                    logger.warning("IRP submission failed for %s: %s", invoice_number, irp_result.error_message)
            else:
                # Mark as not applicable
                Invoice.objects.filter(pk=invoice.pk).update(irn_status='NOT_APPLICABLE')
        except Exception as irp_exc:
            logger.error("IRP integration error for invoice %s: %s", invoice_number, irp_exc)

        # After: invoice.save()
        # Wire in ERP sync (try-import guarded)
        try:
            from apps.nexus_erp.tasks import sync_invoice_to_erp
            sync_invoice_to_erp.delay(str(tenant.id), str(invoice.id))
        except ImportError:
            logger.debug('nexus_erp not installed — skipping ERP invoice sync')
        except Exception:
            logger.exception('ERP sync dispatch failed for invoice %s', invoice.id)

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


def _compute_tax_via_new_engine(tenant, order, line_item):
    """
    Use the Tax Engine v2 to compute tax for one OrderLineItem.
    Returns a TaxQuote on success, None to signal "fall back to legacy".

    Failures (classification error, no GSTRule, missing HSN) return None
    and a warning is logged — the caller then uses the legacy path.
    """
    try:
        from apps.nexus_finance.tax_engine import (
            classify_transaction, compute_tax, resolve_gst_rule,
        )
    except Exception:
        return None

    if not getattr(line_item, 'hsn_code', ''):
        return None

    # Build seller profile from tenant + order (minimal shape — the
    # classifier uses getattr fallbacks for anything missing)
    class _Profile:
        pass
    seller = _Profile()
    seller.country = 'IN'
    seller.state_code = (order.seller_state_code or '').upper() or None
    seller.is_composition = False
    seller.export_under_lut = True

    buyer = _Profile()
    shipping = order.shipping_address if isinstance(order.shipping_address, dict) else {}
    buyer.country = (shipping.get('country') or 'IN').upper()
    buyer.state_code = (order.buyer_state_code or shipping.get('state') or '').upper() or None
    buyer.gstin = shipping.get('gstin') or ''
    buyer.is_gst_registered = bool(buyer.gstin)
    buyer.is_sez = False
    buyer.vat_number = ''
    buyer.is_vat_registered = False

    try:
        txn_type = classify_transaction(seller, buyer, line_item)
    except Exception:
        return None

    rule = resolve_gst_rule(
        tenant=tenant,
        hsn=line_item.hsn_code,
        transaction_type=txn_type,
        state_code=seller.state_code,
    )
    if rule is None:
        return None

    try:
        return compute_tax(
            taxable_paise=int(line_item.line_total_paise or 0),
            hsn=line_item.hsn_code,
            transaction_type=txn_type,
            rule=rule,
            confidence=float(getattr(rule, 'confidence', 1.0)),
        )
    except Exception:
        logger.exception('Tax Engine v2 failed for line %s; falling back', line_item.id)
        return None


def _generate_invoice_pdf(invoice, order, line_items_data: list) -> bytes:
    """Generates a GST-compliant invoice PDF using ReportLab."""
    from io import BytesIO

    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer, pagesize=A4,
        rightMargin=15 * mm, leftMargin=15 * mm,
        topMargin=15 * mm, bottomMargin=15 * mm,
    )
    styles = getSampleStyleSheet()
    elements = []

    elements.append(Paragraph("TAX INVOICE", styles['h1']))
    elements.append(Paragraph(f"Invoice No: {invoice.number}", styles['Normal']))
    elements.append(Paragraph(
        f"Date: {invoice.created_at.strftime('%d %b %Y')}", styles['Normal'],
    ))
    elements.append(Paragraph(f"Order No: {order.order_number}", styles['Normal']))
    elements.append(Spacer(1, 5 * mm))

    buyer_name = ''
    buyer_addr = ''
    if isinstance(order.shipping_address, dict):
        buyer_name = order.shipping_address.get('name', '')
        buyer_addr = ', '.join(filter(None, [
            order.shipping_address.get('line1', ''),
            order.shipping_address.get('city', ''),
            order.shipping_address.get('state', ''),
            order.shipping_address.get('pincode', ''),
        ]))

    details = [
        ['SELLER', 'BUYER'],
        [f"GSTIN: {invoice.gstin_seller or 'N/A'}", buyer_name],
        ['', buyer_addr[:80]],
        ['', f"GSTIN: {invoice.gstin_buyer or 'N/A'}"],
    ]
    dt = Table(details, colWidths=[85 * mm, 85 * mm])
    dt.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#1A1A2E')),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
        ('FONTSIZE', (0, 0), (-1, -1), 8),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
        ('PADDING', (0, 0), (-1, -1), 4),
    ]))
    elements.append(dt)
    elements.append(Spacer(1, 5 * mm))

    rows = [['#', 'Item', 'HSN', 'Qty', 'Rate', 'Total', 'GST']]
    # Use the pure money helpers so paise→rupee conversion is consistent
    # everywhere and easily swappable for multi-currency later.
    from apps.nexus_core.calculations.money import to_rupees

    for i, item in enumerate(line_items_data, 1):
        gst_amt = item.get('cgst', 0) + item.get('sgst', 0) + item.get('igst', 0)
        rows.append([
            str(i),
            str(item.get('name', ''))[:35],
            str(item.get('hsn', '')),
            str(item.get('qty', 0)),
            f"{to_rupees(item.get('unit_price', 0)):.2f}",
            f"{to_rupees(item.get('line_total', 0)):.2f}",
            f"{to_rupees(gst_amt):.2f}",
        ])
    it = Table(rows, colWidths=[8 * mm, 55 * mm, 15 * mm, 10 * mm, 25 * mm, 25 * mm, 22 * mm])
    it.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#2E2E44')),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
        ('FONTSIZE', (0, 0), (-1, -1), 8),
        ('GRID', (0, 0), (-1, -1), 0.3, colors.grey),
        ('PADDING', (0, 0), (-1, -1), 3),
    ]))
    elements.append(it)
    elements.append(Spacer(1, 4 * mm))

    tax_paise = invoice.igst_paise or (invoice.cgst_paise + invoice.sgst_paise)
    tax_label = 'IGST' if invoice.igst_paise else 'CGST + SGST'
    totals = [
        ['Subtotal', f"Rs.{to_rupees(invoice.subtotal_paise):.2f}"],
        [tax_label, f"Rs.{to_rupees(tax_paise):.2f}"],
        ['TOTAL', f"Rs.{to_rupees(invoice.grand_total_paise):.2f}"],
    ]
    tt = Table(totals, colWidths=[130 * mm, 30 * mm])
    tt.setStyle(TableStyle([
        ('ALIGN', (1, 0), (1, -1), 'RIGHT'),
        ('FONTSIZE', (0, 0), (-1, -1), 9),
        ('FONTNAME', (0, -1), (-1, -1), 'Helvetica-Bold'),
        ('LINEABOVE', (0, -1), (-1, -1), 1, colors.black),
        ('PADDING', (0, 0), (-1, -1), 4),
    ]))
    elements.append(tt)

    doc.build(elements)
    return buffer.getvalue()


def _upload_invoice_pdf(tenant, invoice_number: str, pdf_bytes: bytes) -> str:
    """Uploads invoice PDF to MinIO/S3. Returns URL or empty string."""
    try:
        import boto3
        from django.conf import settings

        endpoint = getattr(settings, 'MINIO_ENDPOINT_URL', '')
        access_key = getattr(settings, 'MINIO_ACCESS_KEY', '')
        secret_key = getattr(settings, 'MINIO_SECRET_KEY', '')
        bucket = getattr(settings, 'MINIO_BUCKET_NAME', 'nexus-files')

        if not endpoint or not access_key:
            return ''

        s3 = boto3.client(
            's3',
            endpoint_url=endpoint,
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            region_name='us-east-1',
        )
        key = f"{tenant.schema_name}/invoices/{invoice_number}.pdf"
        s3.put_object(
            Bucket=bucket, Key=key, Body=pdf_bytes,
            ContentType='application/pdf',
        )
        return f"{endpoint}/{bucket}/{key}"

    except Exception as e:
        logger.error("Invoice PDF upload failed: %s", e)
        return ''


@shared_task(bind=True, max_retries=2)
def run_report(self, report_run_id: str):
    """
    Execute a report run. Called on-demand or by scheduled task.
    Generates data, optionally exports to CSV/PDF, uploads to MinIO, stores result_url.
    """
    from apps.nexus_finance.models import ReportRun, ReportTemplate
    from apps.nexus_finance.services.report_engine import ReportEngine
    import csv, io

    try:
        run = ReportRun.objects.all_tenants().get(id=report_run_id)
        run.status     = 'RUNNING'
        run.started_at = timezone.now()
        run.save(update_fields=['status', 'started_at', 'updated_at'])

        result = ReportEngine.compute(run.template, run)

        run.row_count    = len(result.get('rows', []))
        run.status       = 'COMPLETED'
        run.completed_at = timezone.now()

        # Export CSV if requested
        if run.template.output_format == 'CSV':
            columns = result.get('columns', [])
            rows    = result.get('rows', [])
            buf = io.StringIO()
            writer = csv.DictWriter(buf, fieldnames=columns)
            writer.writeheader()
            for row in rows:
                writer.writerow({c: row.get(c, '') for c in columns})
            csv_bytes = buf.getvalue().encode()
            url = _upload_report_file(
                run.template.tenant,
                f'{run.template.name}_{run.id}.csv',
                csv_bytes, 'text/csv',
            )
            if url:
                run.result_url = url

        run.save(update_fields=['row_count', 'status', 'completed_at', 'result_url', 'updated_at'])

        # Update template last_run_at
        ReportTemplate.objects.filter(pk=run.template.pk).update(last_run_at=timezone.now())
        logger.info('Report run %s completed: %d rows', report_run_id, run.row_count)

        # Email CSV to scheduled recipients (if this was triggered by schedule)
        if run.template.recipients_json and run.result_url:
            try:
                _email_report_to_recipients(run)
            except Exception:
                logger.exception(
                    'Report email delivery failed for run %s — CSV is still at %s',
                    run.id, run.result_url,
                )
                # Non-fatal: report was generated and uploaded, just not emailed

    except Exception as exc:
        logger.exception('run_report failed: %s', report_run_id)
        try:
            run.status        = 'FAILED'
            run.error_message = str(exc)[:500]
            run.completed_at  = timezone.now()
            run.save(update_fields=['status', 'error_message', 'completed_at', 'updated_at'])
        except Exception:
            pass
        raise self.retry(exc=exc, countdown=120)


def _upload_report_file(tenant, filename: str, content: bytes, content_type: str) -> str:
    """Upload report file to MinIO/S3. Returns URL or empty string."""
    try:
        import boto3
        from django.conf import settings
        endpoint   = getattr(settings, 'MINIO_ENDPOINT_URL', '')
        access_key = getattr(settings, 'MINIO_ACCESS_KEY', '')
        secret_key = getattr(settings, 'MINIO_SECRET_KEY', '')
        bucket     = getattr(settings, 'MINIO_BUCKET_NAME', 'nexus-files')
        if not endpoint or not access_key:
            return ''
        s3  = boto3.client('s3', endpoint_url=endpoint, aws_access_key_id=access_key,
                           aws_secret_access_key=secret_key, region_name='us-east-1')
        key = f'{tenant.schema_name}/reports/{filename}'
        s3.put_object(Bucket=bucket, Key=key, Body=content, ContentType=content_type)
        return f'{endpoint}/{bucket}/{key}'
    except Exception as e:
        logger.error('Report file upload failed: %s', e)
        return ''


def _email_report_to_recipients(run):
    """
    Email the completed report CSV/PDF to all addresses in ReportTemplate.recipients_json.
    Uses Django's core mail backend (configured in settings).
    """
    from django.core.mail import send_mail, EmailMessage
    from django.conf import settings
    import requests

    recipients = run.template.recipients_json or []
    if not recipients:
        return

    subject = f'[Ecom Nexus] {run.template.name} — {run.template.domain} Report'
    body = (
        f'Your scheduled {run.template.domain} report has been generated.\n\n'
        f'Report: {run.template.name}\n'
        f'Rows: {run.row_count}\n'
        f'Generated at: {run.completed_at}\n\n'
        f'Download: {run.result_url}\n\n'
        f'— Ecom Nexus Reporting'
    )

    # Try to attach the CSV directly (download from MinIO)
    email = EmailMessage(
        subject=subject,
        body=body,
        from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@ecomnexus.com'),
        to=recipients,
    )

    # Attach CSV if URL is reachable and file is small enough (< 10 MB)
    if run.result_url and run.template.output_format == 'CSV':
        try:
            r = requests.get(run.result_url, timeout=30)
            if r.ok and len(r.content) < 10 * 1024 * 1024:
                email.attach(
                    filename=f'{run.template.name}_{run.completed_at.date()}.csv',
                    content=r.content,
                    mimetype='text/csv',
                )
        except Exception:
            pass  # Include link in body instead of attachment

    email.send(fail_silently=False)
    logger.info(
        'Report run %s emailed to %d recipients: %s',
        run.id, len(recipients), recipients,
    )


@shared_task
def schedule_reports():
    """
    Celery Beat — runs every 15 minutes.
    Evaluates all active ReportTemplates with a schedule_cron expression.
    If the cron expression matches the current time window, triggers run_report.

    Cron expressions support standard 5-field format:
    minute hour day-of-month month day-of-week
    e.g. '0 8 * * 1' = every Monday at 08:00
    """
    from croniter import croniter
    from datetime import datetime, timedelta
    from apps.nexus_finance.models import ReportTemplate, ReportRun
    from apps.nexus_core.models import Tenant
    from apps.nexus_core.managers import set_current_tenant

    now = datetime.now()
    # Check window: last 15 minutes (matching our Beat frequency)
    window_start = now - timedelta(minutes=15)

    triggered_count = 0

    for tenant in Tenant.objects.filter(is_active=True):
        set_current_tenant(tenant)
        templates = ReportTemplate.objects.filter(
            tenant=tenant,
            is_active=True,
            is_deleted=False,
        ).exclude(schedule_cron='').exclude(recipients_json=[])

        for template in templates:
            try:
                cron = croniter(template.schedule_cron, window_start)
                next_run = cron.get_next(datetime)
                if next_run <= now:
                    # Idempotency: don't trigger if a run already started in this window
                    recent_run = ReportRun.objects.filter(
                        tenant=tenant,
                        template=template,
                        triggered_by='SCHEDULE',
                        created_at__gte=window_start,
                    ).exists()
                    if not recent_run:
                        run = ReportRun.objects.create(
                            tenant=tenant,
                            template=template,
                            triggered_by='SCHEDULE',
                            filters_snapshot=template.filters_json,
                        )
                        run_report.delay(str(run.id))
                        triggered_count += 1
                        logger.info(
                            'Scheduled report triggered: %s for tenant %s',
                            template.name, tenant.name,
                        )
            except Exception:
                logger.exception(
                    'schedule_reports: failed for template %s tenant %s',
                    template.id, tenant.id,
                )

    return {'triggered': triggered_count}


@shared_task
def refresh_kpi_snapshots():
    """
    Celery Beat — every 5 minutes.
    Recomputes DashboardKPISnapshot for all active tenants.
    After computing, publishes updated KPIs to WebSocket channel group.
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_core.managers import set_current_tenant
    from apps.nexus_finance.models import DashboardKPISnapshot
    from django.db.models import Count, Sum, Q
    from django.utils import timezone

    today = timezone.now().date()
    now   = timezone.now()

    for tenant in Tenant.objects.filter(is_active=True):
        set_current_tenant(tenant)
        try:
            kpis = {}
            from apps.nexus_orders.models import Order, OrderStatus
            order_stats = Order.objects.filter(
                tenant=tenant, created_at__date=today, is_deleted=False
            ).aggregate(
                orders_today=Count('id'),
                revenue=Sum('grand_total_paise'),
                pending=Count('id', filter=Q(status=OrderStatus.PENDING_PAYMENT)),
                confirmed=Count('id', filter=Q(status=OrderStatus.CONFIRMED)),
                delivered=Count('id', filter=Q(status=OrderStatus.DELIVERED)),
                cancelled=Count('id', filter=Q(status=OrderStatus.CANCELLED)),
            )
            kpis.update({
                'orders_today':        order_stats.get('orders_today', 0),
                'revenue_today_paise': order_stats.get('revenue') or 0,
                'pending_orders':      order_stats.get('pending', 0),
                'delivered_today':     order_stats.get('delivered', 0),
            })

            try:
                from apps.nexus_logistics.models import NDR, Shipment
                ship_stats = Shipment.objects.filter(
                    tenant=tenant, created_at__date=today
                ).aggregate(
                    total=Count('id'),
                    ndr=Count('id', filter=Q(status='NDR')),
                    rto=Count('id', filter=Q(status__in=['RTO_INITIATED','RTO_IN_TRANSIT'])),
                )
                kpis.update({
                    'shipments_today': ship_stats.get('total', 0),
                    'ndr_open':        ship_stats.get('ndr', 0),
                    'rto_count':       ship_stats.get('rto', 0),
                })
            except Exception:
                pass

            # Save snapshot
            DashboardKPISnapshot.objects.update_or_create(
                tenant=tenant, snapshot_type='DAILY',
                snapshot_date=today, snapshot_hour=None,
                defaults={'kpis_json': kpis},
            )

            # Push to WebSocket group
            _push_kpis_to_ws(str(tenant.id), kpis)

        except Exception:
            logger.exception('refresh_kpi_snapshots failed for tenant %s', tenant.id)


def _push_kpis_to_ws(tenant_id: str, kpis: dict):
    """Push KPI update to Django Channels WebSocket group."""
    try:
        from channels.layers import get_channel_layer
        from asgiref.sync import async_to_sync
        import json

        layer = get_channel_layer()
        if not layer:
            return

        group_name = f'dashboard_{tenant_id}'
        async_to_sync(layer.group_send)(
            group_name,
            {'type': 'kpi.update', 'kpis': kpis},
        )
    except Exception:
        pass  # WebSocket push is best-effort


@shared_task
def classify_products_nightly():
    """
    Nightly HSN classifier sweep — 03:15 IST.

    For each active tenant, fetches up to HSN_NIGHTLY_MAX_PRODUCTS_PER_TENANT
    products that (a) have no manual `hsn_code`, and (b) have been touched
    in the last 24h. Runs each through `classify_sku`; on success writes
    `suggested_hsn_code` + `hsn_classified_at`, and on high confidence
    (>= HSNClassifier.AI_CONFIDENCE_THRESHOLD) also promotes the value
    straight into `hsn_code`.

    All errors are per-product-swallowed so a single bad SKU never breaks
    the sweep for the rest of the tenant.
    """
    from apps.nexus_core.managers import set_current_tenant
    from apps.nexus_core.models import Tenant
    from apps.nexus_finance.services.hsn_service import classify_sku
    from apps.nexus_finance.tax_engine.hsn_classifier import HSNClassifier
    from apps.nexus_products.models import Product

    now = timezone.now()
    window_start = now - timedelta(hours=24)

    stats = {'tenants': 0, 'classified': 0, 'promoted': 0, 'errors': 0}

    for tenant in Tenant.objects.filter(is_active=True):
        set_current_tenant(tenant)
        try:
            qs = Product.objects.filter(
                tenant=tenant,
                is_deleted=False,
                hsn_code='',
                updated_at__gte=window_start,
            ).order_by('updated_at')[:HSN_NIGHTLY_MAX_PRODUCTS_PER_TENANT]
            products = list(qs)
        except Exception:
            logger.exception('classify_products_nightly: queryset build failed for %s', tenant.id)
            stats['errors'] += 1
            continue

        if not products:
            continue

        stats['tenants'] += 1

        for product in products:
            try:
                result = classify_sku(product, tenant=tenant)
            except Exception:
                logger.exception(
                    'classify_products_nightly: classify_sku failed for sku=%s tenant=%s',
                    product.sku, tenant.id,
                )
                stats['errors'] += 1
                continue

            if result is None:
                continue

            # FALLBACK result means we don't actually have an AI suggestion
            # to persist — skip rather than polluting `suggested_hsn_code`
            # with the sentinel "9999".
            if result.source == 'FALLBACK':
                continue

            update_fields = []
            if result.hsn and result.hsn != product.suggested_hsn_code:
                product.suggested_hsn_code = result.hsn
                update_fields.append('suggested_hsn_code')

            if result.confidence is not None and result.confidence >= HSNClassifier.AI_CONFIDENCE_THRESHOLD:
                if not product.hsn_code:
                    product.hsn_code = result.hsn
                    update_fields.append('hsn_code')
                    stats['promoted'] += 1

            product.hsn_classified_at = now
            update_fields.append('hsn_classified_at')
            update_fields.append('updated_at')

            try:
                product.save(update_fields=list(set(update_fields)))
                stats['classified'] += 1
            except Exception:
                logger.exception(
                    'classify_products_nightly: save failed for sku=%s', product.sku,
                )
                stats['errors'] += 1

    logger.info('classify_products_nightly complete: %s', stats)
    return stats
