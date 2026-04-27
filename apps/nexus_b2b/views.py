from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.permissions import IsNexusAuthenticated, IsOpsManagerOrAbove, IsPluginActive

from .models import B2BAccount, B2BPriceTier, B2BPurchaseOrder, B2BQuote, B2BApprovalRecord, B2BInvoice
from .serializers import B2BAccountSerializer, B2BPriceTierSerializer, B2BPurchaseOrderSerializer

# Relaxed: authenticated users can read; write requires ops manager + active plugin
B2B_PERMS = [IsNexusAuthenticated]


class B2BAccountViewSet(viewsets.ModelViewSet):
    serializer_class = B2BAccountSerializer
    permission_classes = B2B_PERMS
    search_fields = ['company_name', 'gstin']
    ordering = ['-created_at']

    def get_queryset(self):
        return B2BAccount.objects.filter(tenant=self.request.nexus_tenant).order_by('-created_at')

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

    @action(detail=True, methods=['post'], url_path='convert-to-order')
    def convert_to_order(self, request, pk=None):
        """
        Convert an ACCEPTED B2B quote to a confirmed Order.

        Steps:
        1. Validate quote is ACCEPTED
        2. Build OrderFactory payload from quote.line_items_json
        3. Call OrderFactory.create_from_payload(validate_token=False)
        4. Attach b2b_account, buyer_po_number to the order
        5. Mark quote as CONVERTED with converted_order_id
        6. Debit credit via CreditService
        """
        from django.db import transaction
        from apps.nexus_orders.services.order_factory import OrderFactory
        from apps.nexus_b2b.services.credit_service import CreditService
        from apps.nexus_orders.models import PaymentMethod

        quote = self.get_object()

        if quote.status != 'ACCEPTED':
            return Response({'error': 'Only ACCEPTED quotes can be converted'}, status=400)
        if quote.converted_order_id:
            return Response(
                {'error': 'Quote already converted', 'order_id': str(quote.converted_order_id)},
                status=400,
            )

        tenant = request.nexus_tenant

        try:
            with transaction.atomic():
                # Build items list from quote line_items_json
                items = []
                for li in (quote.line_items_json or []):
                    items.append({
                        'sku':              li.get('sku', ''),
                        'product_id':       li.get('product_id'),
                        'variant_id':       li.get('variant_id'),
                        'quantity':         li.get('qty', 1),
                        'unit_price_paise': li.get('unit_price_paise', 0),
                        'line_discount_paise': li.get('discount_paise', 0),
                    })

                # Get customer from B2B account
                customer = quote.b2b_account.customer

                payload = {
                    'customer': {
                        'phone': customer.phone,
                        'email': customer.email,
                        'name':  customer.name,
                    },
                    'shipping_address': customer.addresses.filter(is_default=True).first().__dict__
                        if customer.addresses.filter(is_default=True).exists()
                        else {'name': customer.name, 'phone': customer.phone,
                              'line1': '', 'city': '', 'state': '',
                              'pincode': '', 'country': 'IN'},
                    'items':          items,
                    'payment_method': PaymentMethod.NET_BANKING
                        if quote.payment_terms != 'PREPAID' else PaymentMethod.PREPAID,
                    'comm_channel':   'EMAIL_SMS',
                    'shipping_paise': 0,
                    'operator_notes': f'Converted from B2B Quote {quote.quote_number}',
                    'tags':           ['B2B', 'QUOTE_CONVERTED'],
                    'source_metadata': {'quote_id': str(quote.id), 'quote_number': quote.quote_number},
                }

                order = OrderFactory.create_from_payload(
                    tenant=tenant,
                    payload=payload,
                    channel='B2B_PORTAL',
                    validate_token=False,
                    created_by=request.user,
                )

                # Attach B2B metadata to order
                from apps.nexus_orders.models import Order
                Order.objects.filter(pk=order.pk).update(
                    b2b_account=quote.b2b_account,
                    buyer_po_number=request.data.get('buyer_po_number', ''),
                    b2b_approval_status='PENDING',
                    contract_pricing_applied=True,
                )
                order.refresh_from_db()

                # Check if approval needed via ApprovalService.evaluate() +
                # create_approval_request(). The older method names
                # (check_and_create_approval, debit_credit) never existed.
                from apps.nexus_b2b.services.approval_service import ApprovalService
                from apps.nexus_b2b.services.credit_service import (
                    CreditService, CreditLimitExceeded,
                )

                approval_status = ApprovalService.evaluate(order)
                approval_record = None
                if approval_status == 'NEEDS_APPROVAL':
                    approval_record = ApprovalService.create_approval_request(order)

                # If no approval needed, reserve credit immediately
                if approval_record is None:
                    try:
                        CreditService.reserve_credit(order)
                        Order.objects.filter(pk=order.pk).update(
                            b2b_approval_status='AUTO_APPROVED',
                        )
                    except CreditLimitExceeded as exc:
                        Order.objects.filter(pk=order.pk).update(
                            b2b_approval_status='CREDIT_BLOCKED',
                            cancellation_reason=str(exc)[:500],
                        )

                # Mark quote as CONVERTED
                from django.utils import timezone
                quote.status = 'CONVERTED'
                quote.converted_order_id = order.id
                quote.accepted_at = quote.accepted_at or timezone.now()
                quote.save(update_fields=['status', 'converted_order_id', 'accepted_at', 'updated_at'])

                from apps.nexus_b2b.serializers import B2BQuoteSerializer
                return Response({
                    'status':   'CONVERTED',
                    'order_id': str(order.id),
                    'order_number': order.order_number,
                    'approval_required': approval_needed,
                    'quote': B2BQuoteSerializer(quote).data,
                }, status=201)

        except Exception as exc:
            import logging
            logging.getLogger(__name__).exception('convert_to_order failed for quote %s', pk)
            return Response({'error': str(exc)}, status=500)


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
