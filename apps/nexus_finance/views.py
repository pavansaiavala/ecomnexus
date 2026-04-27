import logging

from django.http import HttpResponse
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.nexus_core.permissions import IsFinanceOrAbove, IsNexusAuthenticated, IsSettingsAdmin

from .models import (
    CarrierReconciliation,
    EWayBill,
    Invoice,
    PlatformSettlement,
    ReportTemplate,
    SettlementFile,
    TaxRule,
    TCSRecord,
)
from .serializers import (
    CarrierReconciliationSerializer,
    InvoiceSerializer,
    PlatformSettlementSerializer,
    ReportRunSerializer,
    ReportTemplateSerializer,
    SettlementFileSerializer,
    TaxRuleSerializer,
)

logger = logging.getLogger(__name__)


class TaxRuleViewSet(viewsets.ModelViewSet):
    serializer_class = TaxRuleSerializer
    permission_classes = [IsSettingsAdmin]
    filterset_fields = ['hsn_code']
    search_fields = ['hsn_code', 'product_type']

    def get_queryset(self):
        return TaxRule.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class InvoiceViewSet(viewsets.ModelViewSet):
    serializer_class = InvoiceSerializer
    filterset_fields = ['is_cancelled', 'payment_status']
    search_fields = ['number', 'gstin_buyer']
    ordering_fields = ['created_at', 'grand_total_paise', 'paid_at']
    http_method_names = ['get', 'post', 'patch', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsFinanceOrAbove()]

    def get_queryset(self):
        return Invoice.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=True, methods=['post'], url_path='mark-paid')
    def mark_paid(self, request, pk=None):
        """POST /api/finance/invoices/:id/mark-paid/ — record manual payment."""
        from django.utils import timezone
        invoice = self.get_object()
        if invoice.is_cancelled:
            return Response(
                {'error': {'code': 'INVOICE_CANCELLED', 'message': 'Cannot mark a cancelled invoice as paid.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        amount = int(request.data.get('amount_paise') or invoice.grand_total_paise)
        if amount <= 0:
            return Response(
                {'error': {'code': 'INVALID_AMOUNT', 'message': 'amount_paise must be positive.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        invoice.amount_paid_paise = min(amount, invoice.grand_total_paise)
        if invoice.amount_paid_paise >= invoice.grand_total_paise:
            invoice.payment_status = 'PAID'
            invoice.paid_at = timezone.now()
        else:
            invoice.payment_status = 'PARTIALLY_PAID'
        invoice.save(update_fields=['amount_paid_paise', 'payment_status', 'paid_at', 'updated_at'])
        return Response(InvoiceSerializer(invoice).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='cancel')
    def cancel_invoice(self, request, pk=None):
        """POST /api/finance/invoices/:id/cancel/ — mark invoice cancelled with reason."""
        invoice = self.get_object()
        if invoice.is_cancelled:
            return Response(
                {'error': {'code': 'ALREADY_CANCELLED', 'message': 'Invoice already cancelled.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        reason = (request.data.get('reason') or '').strip()
        if not reason:
            return Response(
                {'error': {'code': 'REASON_REQUIRED', 'message': 'Cancellation reason is required.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        invoice.is_cancelled = True
        invoice.save(update_fields=['is_cancelled', 'updated_at'])
        return Response(InvoiceSerializer(invoice).data, status=status.HTTP_200_OK)


class CarrierReconciliationViewSet(viewsets.ModelViewSet):
    serializer_class = CarrierReconciliationSerializer
    filterset_fields = ['carrier', 'type', 'status']
    search_fields = ['carrier']
    ordering_fields = ['created_at', 'difference_paise']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsFinanceOrAbove()]

    def get_queryset(self):
        return CarrierReconciliation.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class SettlementFileViewSet(viewsets.ModelViewSet):
    serializer_class = SettlementFileSerializer
    filterset_fields = ['source', 'carrier', 'platform']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsFinanceOrAbove()]

    def get_queryset(self):
        return SettlementFile.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=True, methods=['post'], url_path='process')
    def process(self, request, pk=None):
        """POST /api/finance/settlement-files/:id/process/ — parse and match settlement."""
        sf = self.get_object()
        from apps.nexus_finance.services.reconciliation import ReconciliationService
        result = ReconciliationService.process_settlement_file(sf)
        return Response({
            'settlement_file_id': str(sf.id),
            'matched':       result['matched'],
            'discrepancies': result['discrepancies'],
            'errors':        result['errors'],
            'total_rows':    sf.total_rows,
        })


# ADD new view for COD reconciliation dashboard:
class CODReconciliationDashboardView(APIView):
    """
    GET /api/finance/cod-reconciliation/
    Returns aggregate COD remittance stats: total expected, total received, pending, matched, discrepancies.
    """
    permission_classes = [IsFinanceOrAbove]

    def get(self, request):
        from apps.nexus_payments.models import CODRemittance
        from django.db.models import Count, Sum
        qs = CODRemittance.objects.filter(tenant=request.nexus_tenant)
        stats = qs.values('status').annotate(count=Count('id'), total=Sum('expected_paise'))
        breakdown = {s['status']: {'count': s['count'], 'total_paise': s['total'] or 0} for s in stats}
        totals = qs.aggregate(
            total_expected=Sum('expected_paise'),
            total_received=Sum('received_paise'),
            total_discrepancy=Sum('discrepancy_paise'),
        )
        return Response({
            'breakdown': breakdown,
            'total_expected_paise':    totals['total_expected'] or 0,
            'total_received_paise':    totals['total_received'] or 0,
            'total_discrepancy_paise': totals['total_discrepancy'] or 0,
        })


class PlatformSettlementViewSet(viewsets.ModelViewSet):
    serializer_class = PlatformSettlementSerializer
    filterset_fields = ['platform']
    ordering_fields = ['period_end', 'net_payout_paise']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsFinanceOrAbove()]

    def get_queryset(self):
        return PlatformSettlement.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class ReportTemplateViewSet(viewsets.ModelViewSet):
    serializer_class    = ReportTemplateSerializer
    permission_classes  = [IsFinanceOrAbove]
    filterset_fields    = ['domain', 'is_active']
    search_fields       = ['name']

    def get_queryset(self):
        return ReportTemplate.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=True, methods=['post'], url_path='run')
    def run_now(self, request, pk=None):
        """POST /api/finance/report-templates/:id/run/ — trigger on-demand report run."""
        template = self.get_object()
        from apps.nexus_finance.models import ReportRun
        from apps.nexus_finance.tasks import run_report
        run = ReportRun.objects.create(
            tenant=request.nexus_tenant,
            template=template,
            triggered_by='MANUAL',
            filters_snapshot=template.filters_json,
            created_by=request.user,
        )
        run_report.delay(str(run.id))
        return Response({'run_id': str(run.id), 'status': 'PENDING'}, status=202)


class ReportRunViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class    = ReportRunSerializer
    permission_classes  = [IsFinanceOrAbove]
    filterset_fields    = ['template', 'status', 'triggered_by']

    def get_queryset(self):
        return ReportRun.objects.filter(tenant=self.request.nexus_tenant)


class DashboardStatsView(APIView):
    """
    GET /api/finance/dashboard-stats/
    Fast aggregate view used by the main dashboard.
    Returns today's stats: orders, revenue, shipments, pending actions.
    """
    permission_classes = [IsNexusAuthenticated]

    def get(self, request):
        from django.utils import timezone
        from django.db.models import Count, Sum, Q
        tenant = request.nexus_tenant
        today  = timezone.now().date()

        # Orders today
        try:
            from apps.nexus_orders.models import Order, OrderStatus
            order_stats = Order.objects.filter(
                tenant=tenant, created_at__date=today, is_deleted=False
            ).aggregate(
                total=Count('id'),
                revenue=Sum('grand_total_paise'),
                pending=Count('id', filter=Q(status=OrderStatus.PENDING_PAYMENT)),
                confirmed=Count('id', filter=Q(status=OrderStatus.CONFIRMED)),
            )
        except Exception:
            order_stats = {}

        # Shipments today
        try:
            from apps.nexus_logistics.models import NDR, Shipment
            shipment_stats = Shipment.objects.filter(
                tenant=tenant, created_at__date=today
            ).aggregate(
                total=Count('id'),
                delivered=Count('id', filter=Q(status='DELIVERED')),
                ndr=Count('id', filter=Q(status='NDR')),
            )
        except Exception:
            shipment_stats = {}

        return Response({
            'date':           today.isoformat(),
            'orders_today':   order_stats.get('total', 0),
            'revenue_today_paise': order_stats.get('revenue') or 0,
            'pending_orders': order_stats.get('pending', 0),
            'confirmed_orders': order_stats.get('confirmed', 0),
            'shipments_today': shipment_stats.get('total', 0),
            'delivered_today': shipment_stats.get('delivered', 0),
            'ndr_open':        shipment_stats.get('ndr', 0),
        })


# ─── GST Compliance Views ────────────────────────────────────────────────────

def _resolve_year_month(request):
    """
    Accept either ?month=YYYY-MM or ?year=YYYY&month=MM query params.
    Returns (month_str, year:int, month_num:int) or raises ValueError.
    """
    month_raw = (request.query_params.get('month') or '').strip()
    year_raw = (request.query_params.get('year') or '').strip()

    if month_raw and '-' in month_raw and not year_raw:
        if len(month_raw) != 7 or month_raw[4] != '-':
            raise ValueError('Provide month as YYYY-MM')
        year = int(month_raw[:4])
        m = int(month_raw[5:7])
    elif year_raw and month_raw and '-' not in month_raw:
        year = int(year_raw)
        m = int(month_raw)
    else:
        raise ValueError(
            'Provide either month=YYYY-MM or year=YYYY&month=MM')
    if not 1 <= m <= 12:
        raise ValueError('month must be 1..12')
    return f'{year:04d}-{m:02d}', year, m


class GSTR1ExportView(APIView):
    """
    GET|POST /api/finance/gstr1/export/?year=YYYY&month=MM
    GET|POST /api/finance/gstr1/export/?month=YYYY-MM
    GET|POST /api/finance/gstr1/export/?year=YYYY&month=MM&format=json   (preview)

    Generates a ZIP containing:
    - B2B.json, B2CL.json, B2CS.json, CDNR.json, HSN.json, RECONCILIATION.json
    per GSTN schema.

    FIN-020.
    """
    permission_classes = [IsFinanceOrAbove]

    def get(self, request):
        return self._export(request)

    def post(self, request):
        return self._export(request)

    def _export(self, request):
        try:
            month_str, _y, _m = _resolve_year_month(request)
        except ValueError as exc:
            return Response(
                {'error': {'code': 'INVALID_MONTH', 'message': str(exc)}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        fmt = (request.query_params.get('format') or '').lower()
        try:
            from apps.nexus_finance.services.gstr_service import GSTR1Service
            svc = GSTR1Service(tenant=request.nexus_tenant, month=month_str)

            if fmt == 'json':
                # Dry-run preview: return the raw B2B/B2CL/B2CS/... sections
                invoices = svc._get_invoices()           # noqa: SLF001
                credit_notes = svc._get_credit_notes()   # noqa: SLF001
                b2b = svc._build_b2b(invoices)           # noqa: SLF001
                b2cl = svc._build_b2cl(invoices)         # noqa: SLF001
                b2cs = svc._build_b2cs(invoices)         # noqa: SLF001
                cdnr = svc._build_cdnr(credit_notes)     # noqa: SLF001
                hsn = svc._build_hsn(invoices)           # noqa: SLF001
                recon = svc._build_reconciliation(       # noqa: SLF001
                    invoices, b2b, b2cl, b2cs, cdnr, hsn,
                )
                return Response({
                    'month': month_str,
                    **b2b, **b2cl, **b2cs, **cdnr, **hsn,
                    'reconciliation': recon,
                })

            zip_bytes = svc.generate_zip()
            response = HttpResponse(zip_bytes, content_type='application/zip')
            response['Content-Disposition'] = f'attachment; filename="GSTR1_{month_str}.zip"'
            response['X-GSTR1-Month'] = month_str
            return response

        except Exception as exc:
            logger.exception("GSTR1 export failed for month %s: %s", month_str, exc)
            return Response(
                {'error': {'code': 'GSTR1_EXPORT_FAILED', 'message': str(exc)}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class GSTR3BSummaryView(APIView):
    """
    GET /api/finance/gstr3b/summary/?year=YYYY&month=MM   → JSON (GSTN schema)
    GET /api/finance/gstr3b/summary/?month=YYYY-MM        → JSON (legacy shape)
    GET /api/finance/gstr3b/summary/?year=YYYY&month=MM&format=pdf  → PDF

    FIN-021 / Phase 2.5.
    """
    permission_classes = [IsFinanceOrAbove]

    def get(self, request):
        try:
            month_str, year, month_num = _resolve_year_month(request)
        except ValueError as exc:
            return Response(
                {'error': {'code': 'INVALID_MONTH', 'message': str(exc)}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        export_format = (request.query_params.get('format') or 'json').lower()

        try:
            if export_format == 'pdf':
                # Legacy PDF route still uses the simpler summary generator
                from apps.nexus_finance.services.gstr_service import GSTR3BService as LegacyGSTR3B
                svc = LegacyGSTR3B(tenant=request.nexus_tenant, month=month_str)
                pdf_bytes = svc.generate_pdf_bytes()
                response = HttpResponse(pdf_bytes, content_type='application/pdf')
                response['Content-Disposition'] = f'attachment; filename="GSTR3B_{month_str}.pdf"'
                return response

            # New: full GSTN-schema JSON via gstr3b_service.py
            from apps.nexus_finance.services.gstr3b_service import GSTR3BService
            svc = GSTR3BService(
                tenant=request.nexus_tenant, year=year, month=month_num,
            )
            return Response(svc.generate())

        except Exception as exc:
            logger.exception("GSTR-3B summary failed for %s: %s", month_str, exc)
            return Response(
                {'error': {'code': 'GSTR3B_FAILED', 'message': str(exc)}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class GSTR9AnnualView(APIView):
    """
    GET /api/finance/gstr9/annual/?year=2025-26
    GET /api/finance/gstr9/annual/?fy=2025-26

    Returns the annual GSTR-9 payload built by aggregating 12 monthly
    GSTR-3Bs and reconciling against GSTR-1.
    """
    permission_classes = [IsFinanceOrAbove]

    def get(self, request):
        fy = (request.query_params.get('fy')
              or request.query_params.get('year') or '').strip()
        if not fy:
            return Response(
                {'error': {'code': 'INVALID_FY',
                           'message': 'Provide fy=2025-26 (Indian financial year).'}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            from apps.nexus_finance.services.gstr9_service import GSTR9Service
            svc = GSTR9Service(tenant=request.nexus_tenant, financial_year=fy)
            return Response(svc.generate())
        except ValueError as exc:
            return Response(
                {'error': {'code': 'INVALID_FY', 'message': str(exc)}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except Exception as exc:
            logger.exception("GSTR-9 failed for fy %s: %s", fy, exc)
            return Response(
                {'error': {'code': 'GSTR9_FAILED', 'message': str(exc)}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class ITCIngest2AView(APIView):
    """
    POST /api/finance/itc/ingest-2a/      multipart/form-data file=<csv>

    Parses an uploaded GSTR-2A CSV export and stores one ITCRecord row
    per line.
    """
    permission_classes = [IsFinanceOrAbove]

    def post(self, request):
        upload = request.FILES.get('file')
        if not upload:
            return Response(
                {'error': {'code': 'NO_FILE',
                           'message': "Attach the GSTR-2A CSV as multipart field 'file'."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            from apps.nexus_finance.services.itc_recon_service import ingest_gstr2a
            summary = ingest_gstr2a(
                request.nexus_tenant,
                upload,
                source_file=upload.name[:255],
            )
            return Response(summary, status=status.HTTP_200_OK)
        except Exception as exc:
            logger.exception("ITC 2A ingest failed: %s", exc)
            return Response(
                {'error': {'code': 'ITC_INGEST_FAILED', 'message': str(exc)}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class ITCMatchView(APIView):
    """
    POST /api/finance/itc/match/    {year: 2026, month: 4}

    Reconciles the ingested 2A rows for a period against tenant purchase
    invoices; updates ITCRecord statuses.
    """
    permission_classes = [IsFinanceOrAbove]

    def post(self, request):
        try:
            year = int(request.data.get('year') or request.query_params.get('year'))
            month = int(request.data.get('month') or request.query_params.get('month'))
        except (TypeError, ValueError):
            return Response(
                {'error': {'code': 'INVALID_PERIOD',
                           'message': 'year and month are required integers.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            from apps.nexus_finance.services.itc_recon_service import run_match
            summary = run_match(request.nexus_tenant, year=year, month=month)
            return Response(summary)
        except ValueError as exc:
            return Response(
                {'error': {'code': 'INVALID_PERIOD', 'message': str(exc)}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except Exception as exc:
            logger.exception("ITC match failed for %s-%s: %s", year, month, exc)
            return Response(
                {'error': {'code': 'ITC_MATCH_FAILED', 'message': str(exc)}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class InvoiceRetryIRNView(APIView):
    """
    POST /api/finance/invoices/<uuid:invoice_id>/retry-irn/

    Manual ops retrigger for an invoice's IRN submission. Enqueues the
    Celery retry task with the first-step backoff (60s).
    """
    permission_classes = [IsFinanceOrAbove]

    def post(self, request, invoice_id):
        try:
            invoice = Invoice.objects.get(
                id=invoice_id, tenant=request.nexus_tenant, is_deleted=False,
            )
        except Invoice.DoesNotExist:
            return Response(
                {'error': {'code': 'NOT_FOUND', 'message': 'Invoice not found'}},
                status=status.HTTP_404_NOT_FOUND,
            )

        if invoice.irn:
            return Response(
                {'error': {'code': 'ALREADY_GENERATED',
                           'message': 'IRN already exists for this invoice.',
                           'irn': invoice.irn}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if invoice.irn_status == 'NOT_APPLICABLE':
            return Response(
                {'error': {'code': 'NOT_APPLICABLE',
                           'message': 'E-invoicing not applicable for this tenant.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            from apps.nexus_finance.tasks import (
                IRN_RETRY_BACKOFF_SCHEDULE,
                retry_irn_submission,
            )
            retry_irn_submission.apply_async(
                args=[str(request.nexus_tenant.id), str(invoice.id)],
                countdown=IRN_RETRY_BACKOFF_SCHEDULE[0],
            )
            # Flip back to PENDING_IRN if it was FAILED, so a manual
            # retry can make progress again.
            if invoice.irn_status == 'FAILED':
                Invoice.objects.filter(pk=invoice.pk).update(
                    irn_status='PENDING_IRN',
                )
            return Response(
                {'enqueued': True, 'countdown_seconds': IRN_RETRY_BACKOFF_SCHEDULE[0]},
                status=status.HTTP_202_ACCEPTED,
            )
        except Exception as exc:
            logger.exception("Manual IRN retry failed for %s: %s", invoice.id, exc)
            return Response(
                {'error': {'code': 'RETRY_ENQUEUE_FAILED', 'message': str(exc)}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class InvoiceCancelIRNView(APIView):
    """
    POST /api/finance/invoices/<uuid:invoice_id>/cancel-irn/
    Body: {cancel_reason?: '1'|'2'|'3'|'4', cancel_remark?: str}

    Cancel an already-generated IRN via the GSTN IRP. Only valid within
    24 hours of issue per GSTN rules. On success, clears the IRN fields
    on the invoice and logs the cancellation.
    """
    permission_classes = [IsFinanceOrAbove]

    def post(self, request, invoice_id):
        try:
            invoice = Invoice.objects.get(
                id=invoice_id, tenant=request.nexus_tenant, is_deleted=False,
            )
        except Invoice.DoesNotExist:
            return Response(
                {'error': {'code': 'NOT_FOUND', 'message': 'Invoice not found'}},
                status=status.HTTP_404_NOT_FOUND,
            )

        if not invoice.irn:
            return Response(
                {'error': {'code': 'NO_IRN', 'message': 'Invoice has no IRN to cancel.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        cancel_reason = (request.data.get('cancel_reason') or '1')
        if cancel_reason not in ('1', '2', '3', '4'):
            return Response(
                {'error': {
                    'code': 'INVALID_REASON',
                    'message': 'cancel_reason must be 1 (duplicate), 2 (data entry), 3 (order cancellation), or 4 (other).',
                }},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            from apps.nexus_finance.services.irp_service import IRPService
            svc = IRPService(request.nexus_tenant)
            result = svc.cancel_irn(invoice, cancel_reason=cancel_reason)
            if not result.success:
                return Response(
                    {'error': {
                        'code': 'IRP_CANCEL_FAILED',
                        'message': result.error_message or 'Unknown IRP error',
                    }},
                    status=status.HTTP_502_BAD_GATEWAY,
                )
            # Clear IRN state on local copy
            Invoice.objects.filter(pk=invoice.pk).update(
                irn='', ack_no='', ack_date='', signed_qr_code='',
                signed_invoice='', irn_status='NOT_APPLICABLE',
            )
            return Response({
                'cancelled': True,
                'message': 'IRN cancelled successfully.',
            }, status=status.HTTP_200_OK)
        except Exception as exc:
            logger.exception('IRN cancel failed for invoice %s: %s', invoice_id, exc)
            return Response(
                {'error': {'code': 'IRP_CANCEL_ERROR', 'message': str(exc)[:500]}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class HSNSummaryView(APIView):
    """
    GET /api/finance/hsn-summary/?month=YYYY-MM

    Returns HSN-wise summary: code, qty, taxable value, tax, UQC.
    FIN-022.
    """
    permission_classes = [IsFinanceOrAbove]

    def get(self, request):
        month = request.query_params.get('month', '')
        if not month or len(month) != 7:
            return Response(
                {'error': {'code': 'INVALID_MONTH', 'message': 'Provide month as YYYY-MM'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            from apps.nexus_finance.services.gstr_service import HSNSummaryService
            svc = HSNSummaryService(tenant=request.nexus_tenant, month=month)
            rows = svc.generate()
            return Response({'month': month, 'count': len(rows), 'data': rows})

        except Exception as exc:
            logger.exception("HSN summary failed for month %s: %s", month, exc)
            return Response(
                {'error': {'code': 'HSN_SUMMARY_FAILED', 'message': str(exc)}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class InvoiceIRNView(APIView):
    """
    POST /api/finance/invoices/:invoice_id/submit-irn/

    Submits invoice to GSTN IRP to generate IRN.
    Only applicable when tenant turnover > ₹5cr.
    FIN-008.
    """
    permission_classes = [IsFinanceOrAbove]

    def post(self, request, invoice_id):
        try:
            invoice = Invoice.objects.get(
                id=invoice_id, tenant=request.nexus_tenant, is_deleted=False
            )
        except Invoice.DoesNotExist:
            return Response(
                {'error': {'code': 'NOT_FOUND', 'message': 'Invoice not found'}},
                status=status.HTTP_404_NOT_FOUND,
            )

        from apps.nexus_finance.services.irp_service import IRPService
        svc = IRPService(tenant=request.nexus_tenant)

        if not svc.is_applicable():
            return Response(
                {'error': {
                    'code': 'NOT_APPLICABLE',
                    'message': 'E-invoicing not applicable: tenant turnover < ₹5cr',
                }},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if invoice.irn:
            return Response({
                'irn': invoice.irn,
                'ack_no': invoice.ack_no,
                'ack_date': invoice.ack_date,
                'message': 'IRN already generated',
            })

        result = svc.submit_invoice(invoice)

        if result.success:
            return Response({
                'success': True,
                'irn': result.irn,
                'ack_no': result.ack_no,
                'ack_date': result.ack_date,
                'signed_qr_code': result.signed_qr_code,
            })
        else:
            return Response(
                {
                    'success': False,
                    'error': {
                        'code': result.error_code or 'IRP_FAILED',
                        'message': result.error_message,
                    },
                    'irn_status': invoice.irn_status,
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )


class TenantGSTNConfigView(APIView):
    """
    GET/POST /api/finance/gstn-config/

    Manage GSTN API credentials (stored as encrypted TenantSettings).
    FIN-008 configuration endpoint.
    """
    permission_classes = [IsSettingsAdmin]

    GSTN_KEYS = [
        'gstn_api_key',
        'gstn_username',
        'gstn_password',
        'seller_gstin',
        'gstn_client_id',
        'gstn_client_secret',
        'annual_turnover_paise',
    ]

    def get(self, request):
        from apps.nexus_core.models import TenantSettings
        config = {}
        for key in self.GSTN_KEYS:
            val = TenantSettings.get(request.nexus_tenant, key, None)
            if key in ('gstn_password', 'gstn_api_key', 'gstn_client_secret') and val:
                config[key] = '***'  # Mask sensitive values
            else:
                config[key] = val
        return Response(config)

    def post(self, request):
        from apps.nexus_core.models import TenantSettings
        data = request.data
        updated = []

        for key in self.GSTN_KEYS:
            if key in data:
                value = data[key]
                is_sensitive = key in ('gstn_password', 'gstn_api_key', 'gstn_client_secret')
                TenantSettings.set(
                    request.nexus_tenant,
                    key,
                    value,
                    data_type='STRING' if not isinstance(value, int) else 'INTEGER',
                )
                updated.append(key)

        return Response({'updated': updated, 'message': 'GSTN config saved'})


# ─── TCS Reconciliation ────────────────────────────────────────────────────────


class TCSRecordViewSet(viewsets.ModelViewSet):
    """
    CRUD for TCS (Tax Collected at Source) records.
    Amazon/Flipkart deduct 1% TCS from seller settlements.
    Sellers reclaim via GSTR-3B offset.

    GET  /api/finance/tcs/           — list with filters (marketplace, status, year, month)
    POST /api/finance/tcs/           — create manually or from settlement upload
    GET  /api/finance/tcs/summary/   — aggregate receivable by marketplace and status
    POST /api/finance/tcs/:id/claim/ — mark as CLAIMED (after GSTR-3B offset)
    """
    permission_classes = [IsFinanceOrAbove]
    filterset_fields = ['marketplace', 'status', 'period_year', 'period_month']
    ordering_fields = ['period_year', 'period_month', 'tcs_amount_paise', 'created_at']
    ordering = ['-period_year', '-period_month']

    def get_queryset(self):
        return TCSRecord.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant)

    def get_serializer_class(self):
        from rest_framework import serializers

        class TCSRecordSerializer(serializers.ModelSerializer):
            class Meta:
                model = TCSRecord
                fields = [
                    'id', 'marketplace', 'settlement_id', 'period_year', 'period_month',
                    'taxable_turnover_paise', 'tcs_rate_bps', 'tcs_amount_paise',
                    'marketplace_gstin', 'status', 'notes', 'created_at', 'updated_at',
                ]
                read_only_fields = ['id', 'created_at', 'updated_at']

        return TCSRecordSerializer

    @action(detail=False, methods=['get'], url_path='summary')
    def summary(self, request):
        """Aggregate TCS receivable grouped by marketplace and status."""
        from django.db.models import Sum, Count

        tenant = request.nexus_tenant
        rows = (
            TCSRecord.objects
            .filter(tenant=tenant)
            .values('marketplace', 'status')
            .annotate(
                total_tcs_paise=Sum('tcs_amount_paise'),
                total_turnover_paise=Sum('taxable_turnover_paise'),
                count=Count('id'),
            )
            .order_by('marketplace', 'status')
        )

        pending_paise = (
            TCSRecord.objects
            .filter(tenant=tenant, status='PENDING')
            .aggregate(total=Sum('tcs_amount_paise'))['total'] or 0
        )
        filed_paise = (
            TCSRecord.objects
            .filter(tenant=tenant, status='FILED')
            .aggregate(total=Sum('tcs_amount_paise'))['total'] or 0
        )

        return Response({
            'breakdown': list(rows),
            'total_pending_receivable_paise': pending_paise,
            'total_filed_receivable_paise': filed_paise,
            'total_receivable_paise': pending_paise + filed_paise,
        })

    @action(detail=True, methods=['post'], url_path='claim')
    def claim(self, request, pk=None):
        """Mark a TCS record as CLAIMED after GSTR-3B offset."""
        record = self.get_object()
        if record.status == 'CLAIMED':
            return Response({'error': 'Already claimed'}, status=400)
        record.status = 'CLAIMED'
        record.notes = (record.notes + '\n' if record.notes else '') + request.data.get('notes', '')
        record.save(update_fields=['status', 'notes', 'updated_at'])

        # Post a matching ledger entry: debit TCS_RECEIVABLE, credit TCS_CLAIMED
        try:
            import uuid
            from django.utils import timezone as tz
            from .models import FinancialLedger
            txn_id = uuid.uuid4()
            now = tz.now()
            FinancialLedger.objects.bulk_create([
                FinancialLedger(
                    tenant=record.tenant, transaction_id=txn_id,
                    account='TCS_CLAIMED', debit_paise=record.tcs_amount_paise, credit_paise=0,
                    entity_type='TCSRecord', entity_id=str(record.id),
                    description=f'TCS claimed — {record.marketplace} {record.period_year}-{record.period_month:02d}',
                    occurred_at=now, idempotency_key=f'tcs-claim-{record.id}',
                ),
                FinancialLedger(
                    tenant=record.tenant, transaction_id=txn_id,
                    account='TCS_RECEIVABLE', debit_paise=0, credit_paise=record.tcs_amount_paise,
                    entity_type='TCSRecord', entity_id=str(record.id),
                    description=f'TCS cleared from receivable — {record.marketplace}',
                    occurred_at=now, idempotency_key=f'tcs-claim-credit-{record.id}',
                ),
            ])
        except Exception:
            logger.exception('TCS ledger entry failed for record %s', pk)

        return Response(self.get_serializer(record).data)


# ─── E-Way Bill ────────────────────────────────────────────────────────────────


class EWayBillViewSet(viewsets.ModelViewSet):
    """
    E-Way Bill management via NIC GST API v1.03.

    GET  /api/finance/eway-bills/          — list tenant e-way bills
    POST /api/finance/eway-bills/generate/ — generate new e-way bill
    POST /api/finance/eway-bills/:id/cancel/ — cancel an e-way bill
    """
    permission_classes = [IsFinanceOrAbove]
    filterset_fields = ['status']
    ordering_fields = ['created_at', 'valid_upto']
    ordering = ['-created_at']
    http_method_names = ['get', 'head', 'options']  # direct CRUD disabled; use custom actions

    def get_queryset(self):
        return EWayBill.objects.filter(tenant=self.request.nexus_tenant, is_deleted=False)

    def get_serializer_class(self):
        from rest_framework import serializers

        class EWayBillSerializer(serializers.ModelSerializer):
            class Meta:
                model = EWayBill
                fields = [
                    'id', 'order', 'ewb_number', 'gstin_supplier', 'gstin_recipient',
                    'document_number', 'document_date', 'total_value', 'hsn_code',
                    'transport_mode', 'vehicle_number', 'distance_km', 'status',
                    'valid_upto', 'nic_response', 'cancel_reason', 'cancelled_at',
                    'created_at', 'updated_at',
                ]
                read_only_fields = [
                    'id', 'ewb_number', 'status', 'valid_upto', 'nic_response',
                    'cancelled_at', 'created_at', 'updated_at',
                ]

        return EWayBillSerializer

    @action(detail=False, methods=['post'], url_path='generate')
    def generate(self, request):
        """
        POST /api/finance/eway-bills/generate/
        Body: {
            order_id, invoice_number, hsn_code (optional),
            gstin, username, password
        }
        Calls NIC API, persists the EWayBill record, returns it.
        """
        from apps.nexus_bridges.services.eway_bill import EWayBillError, EWayBillService, build_ewb_payload
        from apps.nexus_orders.models import Order

        order_id = request.data.get('order_id')
        invoice_number = (request.data.get('invoice_number') or '').strip()
        hsn_code = (request.data.get('hsn_code') or '00000000').strip()
        gstin = (request.data.get('gstin') or '').strip()
        username = (request.data.get('username') or '').strip()
        password = (request.data.get('password') or '').strip()

        missing = [f for f, v in [
            ('order_id', order_id), ('invoice_number', invoice_number),
            ('gstin', gstin), ('username', username), ('password', password),
        ] if not v]
        if missing:
            return Response(
                {'error': {'code': 'MISSING_FIELDS', 'message': f"Required: {', '.join(missing)}"}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            order = Order.objects.get(id=order_id, tenant=request.nexus_tenant, is_deleted=False)
        except Order.DoesNotExist:
            return Response(
                {'error': {'code': 'ORDER_NOT_FOUND', 'message': 'Order not found'}},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            svc = EWayBillService(gstin=gstin, username=username, password=password)
            payload = build_ewb_payload(order, invoice_number, hsn_code)
            nic_data = svc.generate(payload)
        except EWayBillError as exc:
            return Response(
                {'error': {'code': 'NIC_API_ERROR', 'message': str(exc)}},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        except Exception as exc:
            logger.exception('EWB generation failed for order %s: %s', order_id, exc)
            return Response(
                {'error': {'code': 'EWB_GENERATION_FAILED', 'message': str(exc)}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        from django.utils.dateparse import parse_datetime
        ewb_number = str(nic_data.get('ewayBillNo', '') or nic_data.get('EwbNo', ''))
        valid_upto_raw = nic_data.get('validUpto') or nic_data.get('validTill')
        valid_upto = parse_datetime(valid_upto_raw) if valid_upto_raw else None

        ewb = EWayBill.objects.create(
            tenant=request.nexus_tenant,
            created_by=request.user,
            order=order,
            ewb_number=ewb_number,
            gstin_supplier=gstin,
            gstin_recipient=getattr(order, 'buyer_gstin', '') or '',
            document_number=invoice_number,
            document_date=__import__('datetime').date.today(),
            total_value=order.grand_total_paise,
            hsn_code=hsn_code,
            status='GENERATED',
            valid_upto=valid_upto,
            nic_response=nic_data,
        )
        return Response(self.get_serializer(ewb).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='cancel')
    def cancel(self, request, pk=None):
        """
        POST /api/finance/eway-bills/:id/cancel/
        Body: {reason_code (optional, default 1), gstin, username, password}
        reason_code: 1=Duplicate, 2=Order cancelled, 3=Data entry mistake, 4=Others
        """
        from apps.nexus_bridges.services.eway_bill import EWayBillError, EWayBillService

        ewb = self.get_object()

        if ewb.status == 'CANCELLED':
            return Response(
                {'error': {'code': 'ALREADY_CANCELLED', 'message': 'E-way bill already cancelled.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not ewb.ewb_number:
            return Response(
                {'error': {'code': 'NO_EWB_NUMBER', 'message': 'E-way bill number not yet assigned.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        gstin = (request.data.get('gstin') or '').strip()
        username = (request.data.get('username') or '').strip()
        password = (request.data.get('password') or '').strip()
        reason_code = int(request.data.get('reason_code') or 1)

        missing = [f for f, v in [('gstin', gstin), ('username', username), ('password', password)] if not v]
        if missing:
            return Response(
                {'error': {'code': 'MISSING_FIELDS', 'message': f"Required: {', '.join(missing)}"}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if reason_code not in (1, 2, 3, 4):
            return Response(
                {'error': {'code': 'INVALID_REASON_CODE', 'message': 'reason_code must be 1, 2, 3, or 4.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            svc = EWayBillService(gstin=gstin, username=username, password=password)
            nic_data = svc.cancel(ewb.ewb_number, reason_code=reason_code)
        except EWayBillError as exc:
            return Response(
                {'error': {'code': 'NIC_API_ERROR', 'message': str(exc)}},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        except Exception as exc:
            logger.exception('EWB cancel failed for %s: %s', ewb.ewb_number, exc)
            return Response(
                {'error': {'code': 'EWB_CANCEL_FAILED', 'message': str(exc)}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        ewb.status = 'CANCELLED'
        ewb.cancelled_at = timezone.now()
        ewb.cancel_reason = str(nic_data.get('cancelDate') or reason_code)
        ewb.nic_response = {**ewb.nic_response, 'cancel_response': nic_data}
        ewb.save(update_fields=['status', 'cancelled_at', 'cancel_reason', 'nic_response', 'updated_at'])
        return Response(self.get_serializer(ewb).data, status=status.HTTP_200_OK)
