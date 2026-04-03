from rest_framework import viewsets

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
    SettlementFileSerializer,
    TaxRuleSerializer,
)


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
    filterset_fields = ['is_cancelled']
    search_fields = ['number', 'gstin_buyer']
    ordering_fields = ['created_at', 'grand_total_paise']
    http_method_names = ['get', 'post', 'patch', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsFinanceOrAbove()]

    def get_queryset(self):
        return Invoice.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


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
