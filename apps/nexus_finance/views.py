import logging

from django.http import HttpResponse
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.nexus_core.permissions import IsFinanceOrAbove, IsNexusAuthenticated, IsSettingsAdmin

from .models import (
    CarrierReconciliation,
    Invoice,
    PlatformSettlement,
    SettlementFile,
    TaxRule,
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

class GSTR1ExportView(APIView):
    """
    POST /api/finance/gstr1/export/?month=YYYY-MM

    Generates a ZIP containing:
    - B2B.json, B2CL.json, B2CS.json, CDNR.json, HSN.json, RECONCILIATION.json
    per GSTN schema.

    FIN-020.
    """
    permission_classes = [IsFinanceOrAbove]

    def post(self, request):
        month = request.query_params.get('month', '')
        if not month or len(month) != 7 or month[4] != '-':
            return Response(
                {'error': {'code': 'INVALID_MONTH', 'message': 'Provide month as YYYY-MM'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            from apps.nexus_finance.services.gstr_service import GSTR1Service
            svc = GSTR1Service(tenant=request.nexus_tenant, month=month)
            zip_bytes = svc.generate_zip()

            response = HttpResponse(
                zip_bytes,
                content_type='application/zip',
            )
            response['Content-Disposition'] = f'attachment; filename="GSTR1_{month}.zip"'
            response['X-GSTR1-Month'] = month
            return response

        except Exception as exc:
            logger.exception("GSTR1 export failed for month %s: %s", month, exc)
            return Response(
                {'error': {'code': 'GSTR1_EXPORT_FAILED', 'message': str(exc)}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class GSTR3BSummaryView(APIView):
    """
    GET /api/finance/gstr3b/summary/?month=YYYY-MM   → JSON
    GET /api/finance/gstr3b/summary/?month=YYYY-MM&format=pdf  → PDF

    FIN-021.
    """
    permission_classes = [IsFinanceOrAbove]

    def get(self, request):
        month = request.query_params.get('month', '')
        if not month or len(month) != 7:
            return Response(
                {'error': {'code': 'INVALID_MONTH', 'message': 'Provide month as YYYY-MM'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        export_format = request.query_params.get('format', 'json').lower()

        try:
            from apps.nexus_finance.services.gstr_service import GSTR3BService
            svc = GSTR3BService(tenant=request.nexus_tenant, month=month)

            if export_format == 'pdf':
                pdf_bytes = svc.generate_pdf_bytes()
                response = HttpResponse(pdf_bytes, content_type='application/pdf')
                response['Content-Disposition'] = f'attachment; filename="GSTR3B_{month}.pdf"'
                return response
            else:
                data = svc.generate_json()
                return Response(data)

        except Exception as exc:
            logger.exception("GSTR-3B summary failed for month %s: %s", month, exc)
            return Response(
                {'error': {'code': 'GSTR3B_FAILED', 'message': str(exc)}},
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
