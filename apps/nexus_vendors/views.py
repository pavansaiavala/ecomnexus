from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from apps.nexus_core.permissions import IsOpsManagerOrAbove, IsNexusAuthenticated

from .models import GRN, PurchaseOrder, Vendor, VendorDocument, VendorProduct, VendorInvoice
from .serializers import (
    GRNSerializer, PurchaseOrderSerializer, VendorDetailSerializer,
    VendorListSerializer, VendorDocumentSerializer, VendorProductSerializer,
)

VENDOR_PERMS = [IsOpsManagerOrAbove]


class VendorViewSet(viewsets.ModelViewSet):
    permission_classes = VENDOR_PERMS
    filterset_fields = ['kyc_status', 'is_active']
    search_fields    = ['code', 'name', 'gstin']

    def get_queryset(self):
        return Vendor.objects.filter(tenant=self.request.nexus_tenant)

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


class VendorDocumentViewSet(viewsets.ModelViewSet):
    permission_classes = VENDOR_PERMS
    serializer_class   = VendorDocumentSerializer
    filterset_fields   = ['vendor', 'doc_type', 'status']

    def get_queryset(self):
        return VendorDocument.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class VendorProductViewSet(viewsets.ModelViewSet):
    permission_classes = VENDOR_PERMS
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
    permission_classes = VENDOR_PERMS
    serializer_class   = PurchaseOrderSerializer
    filterset_fields   = ['status', 'vendor']
    search_fields      = ['po_number']

    def get_queryset(self):
        return PurchaseOrder.objects.filter(tenant=self.request.nexus_tenant).select_related('vendor')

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
    permission_classes = VENDOR_PERMS
    serializer_class   = GRNSerializer
    filterset_fields   = ['status', 'purchase_order']

    def get_queryset(self):
        return GRN.objects.filter(tenant=self.request.nexus_tenant)
