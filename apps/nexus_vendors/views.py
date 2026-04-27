from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from apps.nexus_core.permissions import IsOpsManagerOrAbove, IsVendorUser, IsOpsManagerOrVendor

from .models import GRN, PurchaseOrder, Vendor, VendorDocument, VendorProduct, VendorInvoice
from .serializers import (
    GRNSerializer, PurchaseOrderSerializer, VendorDetailSerializer,
    VendorListSerializer, VendorDocumentSerializer, VendorProductSerializer,
    VendorInvoiceSerializer,
)


class VendorViewSet(viewsets.ModelViewSet):
    filterset_fields = ['kyc_status', 'is_active']
    search_fields    = ['code', 'name', 'gstin']

    def get_permissions(self):
        # Vendors can only read their own record; ops can do everything
        if self.action in ('list', 'retrieve'):
            return [IsOpsManagerOrVendor()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        qs = Vendor.objects.filter(tenant=self.request.nexus_tenant).order_by('-created_at')
        # Vendors can only see their own vendor record
        if self.request.user.role == 'VENDOR' and self.request.user.vendor_id:
            qs = qs.filter(id=self.request.user.vendor_id)
        return qs

    def get_serializer_class(self):
        return VendorListSerializer if self.action == 'list' else VendorDetailSerializer

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=True, methods=['post'], url_path='approve-kyc')
    def approve_kyc(self, request, pk=None):
        from django.utils import timezone
        vendor = self.get_object()
        vendor.kyc_status = 'APPROVED'
        vendor.kyc_reviewed_by = request.user
        vendor.kyc_reviewed_at = timezone.now()
        vendor.kyc_notes = request.data.get('notes', '')
        vendor.save(update_fields=['kyc_status','kyc_reviewed_by','kyc_reviewed_at','kyc_notes','updated_at'])
        return Response({'kyc_status': 'APPROVED'})

    @action(detail=True, methods=['post'], url_path='reject-kyc')
    def reject_kyc(self, request, pk=None):
        from django.utils import timezone
        vendor = self.get_object()
        vendor.kyc_status = 'REJECTED'
        vendor.kyc_reviewed_by = request.user
        vendor.kyc_reviewed_at = timezone.now()
        vendor.kyc_notes = request.data.get('reason', '')
        vendor.save(update_fields=['kyc_status','kyc_reviewed_by','kyc_reviewed_at','kyc_notes','updated_at'])
        return Response({'kyc_status': 'REJECTED'})

    @action(detail=True, methods=['post'], url_path='create-portal-user')
    def create_portal_user(self, request, pk=None):
        """
        POST /api/vendors/:id/create-portal-user/
        Creates a User with role=VENDOR linked to this vendor.
        Body: {"email": "vendor@company.com", "password": "temp_password"}
        """
        vendor = self.get_object()
        email    = request.data.get('email', '').strip()
        password = request.data.get('password', '')

        if not email or not password:
            return Response({'error': 'email and password required'}, status=400)

        from apps.nexus_core.models import User
        if User.objects.filter(email=email).exists():
            return Response({'error': 'User with this email already exists'}, status=400)

        user = User.objects.create_user(
            email=email,
            password=password,
            tenant=request.nexus_tenant,
            role='VENDOR',
            first_name=vendor.primary_contact_name,
        )
        user.vendor = vendor
        user.save(update_fields=['vendor'])

        return Response({
            'user_id': str(user.id),
            'email': user.email,
            'role': 'VENDOR',
            'vendor_id': str(vendor.id),
        }, status=201)


class VendorDocumentViewSet(viewsets.ModelViewSet):
    permission_classes = [IsOpsManagerOrAbove]
    serializer_class   = VendorDocumentSerializer
    filterset_fields   = ['vendor', 'doc_type', 'status']

    def get_queryset(self):
        return VendorDocument.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class VendorProductViewSet(viewsets.ModelViewSet):
    permission_classes = [IsOpsManagerOrAbove]
    serializer_class   = VendorProductSerializer
    filterset_fields   = ['vendor', 'approval_status']
    search_fields      = ['vendor_sku', 'vendor_name']

    def get_queryset(self):
        return VendorProduct.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=True, methods=['post'], url_path='approve')
    def approve(self, request, pk=None):
        vp = self.get_object()
        vp.approval_status = 'APPROVED'
        vp.approved_by = request.user
        vp.mapped_product_id = request.data.get('mapped_product_id')
        vp.save(update_fields=['approval_status', 'approved_by', 'mapped_product_id', 'updated_at'])
        return Response({'approval_status': 'APPROVED'})


class PurchaseOrderViewSet(viewsets.ModelViewSet):
    serializer_class   = PurchaseOrderSerializer
    filterset_fields   = ['status', 'vendor']
    search_fields      = ['po_number']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsOpsManagerOrVendor()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        qs = PurchaseOrder.objects.filter(tenant=self.request.nexus_tenant).select_related('vendor')
        if self.request.user.role == 'VENDOR' and self.request.user.vendor_id:
            qs = qs.filter(vendor_id=self.request.user.vendor_id)
        return qs

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=True, methods=['post'], url_path='confirm')
    def confirm(self, request, pk=None):
        from django.utils import timezone
        po = self.get_object()
        po.status = 'CONFIRMED'
        po.confirmed_at = timezone.now()
        po.save(update_fields=['status', 'confirmed_at', 'updated_at'])
        return Response({'status': 'CONFIRMED'})

    @action(detail=True, methods=['post'], url_path='grn')
    def create_grn(self, request, pk=None):
        po = self.get_object()
        from apps.nexus_vendors.services.po_service import POService
        grn_items = request.data.get('grn_items', [])
        try:
            grn = POService.process_grn(po, grn_items, received_by=request.user)
            return Response({'grn_number': grn.grn_number, 'status': grn.status}, status=201)
        except Exception as e:
            return Response({'error': str(e)}, status=400)


class GRNViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class   = GRNSerializer
    filterset_fields   = ['status', 'purchase_order']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsOpsManagerOrVendor()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        qs = GRN.objects.filter(tenant=self.request.nexus_tenant)
        if self.request.user.role == 'VENDOR' and self.request.user.vendor_id:
            qs = qs.filter(purchase_order__vendor_id=self.request.user.vendor_id)
        return qs


class VendorInvoiceViewSet(viewsets.ModelViewSet):
    serializer_class   = VendorInvoiceSerializer
    filterset_fields   = ['status', 'vendor', 'purchase_order', 'match_status']
    search_fields      = ['invoice_number']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsOpsManagerOrVendor()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        qs = VendorInvoice.objects.filter(tenant=self.request.nexus_tenant)
        if self.request.user.role == 'VENDOR' and self.request.user.vendor_id:
            qs = qs.filter(vendor_id=self.request.user.vendor_id)
        return qs

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=True, methods=['post'], url_path='match')
    def run_match(self, request, pk=None):
        """POST /api/vendors/invoices/:id/match/ — run 3-way match."""
        invoice = self.get_object()
        from apps.nexus_vendors.services.po_service import POService
        result = POService.match_vendor_invoice(request.nexus_tenant, invoice)
        return Response(result)
