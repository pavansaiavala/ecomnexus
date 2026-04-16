from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.permissions import IsOpsManagerOrAbove, IsPluginActive

from .models import B2BAccount, B2BPriceTier, B2BPurchaseOrder, B2BQuote, B2BApprovalRecord, B2BInvoice
from .serializers import B2BAccountSerializer, B2BPriceTierSerializer, B2BPurchaseOrderSerializer

B2B_PERMS = [IsOpsManagerOrAbove, IsPluginActive.for_plugin('B2B_PORTAL')]


class B2BAccountViewSet(viewsets.ModelViewSet):
    serializer_class = B2BAccountSerializer
    permission_classes = B2B_PERMS
    search_fields = ['company_name', 'gstin']

    def get_queryset(self):
        return B2BAccount.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class B2BPurchaseOrderViewSet(viewsets.ModelViewSet):
    serializer_class = B2BPurchaseOrderSerializer
    permission_classes = B2B_PERMS
    filterset_fields = ['status', 'b2b_account']
    search_fields = ['po_number']

    def get_queryset(self):
        return B2BPurchaseOrder.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class B2BPriceTierViewSet(viewsets.ModelViewSet):
    serializer_class = B2BPriceTierSerializer
    permission_classes = B2B_PERMS
    filterset_fields = ['product', 'b2b_account']

    def get_queryset(self):
        return B2BPriceTier.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


# ── Phase 7 B2B additions ─────────────────────────────────────────────────


class B2BQuoteViewSet(viewsets.ModelViewSet):
    """CRUD + lifecycle actions for B2B quotes."""
    permission_classes = B2B_PERMS
    filterset_fields   = ['status', 'b2b_account']
    search_fields      = ['quote_number']

    def get_queryset(self):
        return B2BQuote.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        import uuid
        from django.utils import timezone
        quote_number = f'QT-{timezone.now().year}-{str(uuid.uuid4())[:8].upper()}'
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user,
                        quote_number=quote_number)

    @action(detail=True, methods=['post'], url_path='send')
    def send_to_customer(self, request, pk=None):
        from django.utils import timezone
        quote = self.get_object()
        quote.status  = 'SENT'
        quote.sent_at = timezone.now()
        quote.save(update_fields=['status', 'sent_at', 'updated_at'])
        return Response({'status': 'SENT', 'sent_at': quote.sent_at})

    @action(detail=True, methods=['post'], url_path='accept')
    def customer_accept(self, request, pk=None):
        from django.utils import timezone
        quote = self.get_object()
        if quote.status not in ('SENT', 'COUNTER'):
            return Response({'error': 'Quote must be SENT or COUNTER to accept'}, status=400)
        quote.status      = 'ACCEPTED'
        quote.accepted_at = timezone.now()
        quote.save(update_fields=['status', 'accepted_at', 'updated_at'])
        return Response({'status': 'ACCEPTED'})

    @action(detail=True, methods=['post'], url_path='convert')
    def convert_to_order(self, request, pk=None):
        """Convert an ACCEPTED quote to a confirmed Order."""
        quote = self.get_object()
        if quote.status != 'ACCEPTED':
            return Response({'error': 'Only ACCEPTED quotes can be converted'}, status=400)
        # Stub: full implementation creates Order via OrderFactory
        return Response({'status': 'CONVERTED', 'message': 'Order creation stub — full in Phase 12'})


class B2BApprovalViewSet(viewsets.ModelViewSet):
    """Read and decide on pending B2B approval records."""
    permission_classes = B2B_PERMS
    filterset_fields   = ['decision', 'required_role']
    http_method_names  = ['get', 'head', 'options']

    def get_queryset(self):
        return B2BApprovalRecord.objects.filter(tenant=self.request.nexus_tenant)

    @action(detail=True, methods=['post'], url_path='approve')
    def approve(self, request, pk=None):
        from apps.nexus_b2b.services.approval_service import ApprovalService
        record = self.get_object()
        ApprovalService.approve(record, request.user)
        return Response({'decision': 'APPROVED'})

    @action(detail=True, methods=['post'], url_path='reject')
    def reject(self, request, pk=None):
        from apps.nexus_b2b.services.approval_service import ApprovalService
        record = self.get_object()
        reason = request.data.get('reason', '')
        ApprovalService.reject(record, request.user, reason)
        return Response({'decision': 'REJECTED'})


class B2BInvoiceViewSet(viewsets.ReadOnlyModelViewSet):
    """Read B2B invoices. Creation is triggered programmatically."""
    permission_classes = B2B_PERMS
    filterset_fields   = ['status', 'b2b_account']
    search_fields      = ['invoice_number']

    def get_queryset(self):
        return B2BInvoice.objects.filter(tenant=self.request.nexus_tenant)

    @action(detail=True, methods=['post'], url_path='record-payment')
    def record_payment(self, request, pk=None):
        invoice = self.get_object()
        amount_paise = int(request.data.get('amount_paise', 0))
        if amount_paise <= 0:
            return Response({'error': 'amount_paise must be positive'}, status=400)
        from apps.nexus_b2b.services.credit_service import CreditService
        CreditService.record_payment(invoice.b2b_account, amount_paise, str(invoice.id))
        invoice.paid_paise += amount_paise
        if invoice.paid_paise >= invoice.total_paise:
            invoice.status = 'PAID'
            from django.utils import timezone
            invoice.paid_at = timezone.now()
        else:
            invoice.status = 'PARTIALLY_PAID'
        invoice.save(update_fields=['paid_paise', 'status', 'paid_at', 'updated_at'])
        return Response({'paid_paise': invoice.paid_paise, 'status': invoice.status})
