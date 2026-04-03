from rest_framework import viewsets

from apps.nexus_core.permissions import IsFinanceOrAbove, IsNexusAuthenticated

from .models import CODRemittance, Payment, PaymentLink, Refund
from .serializers import (
    CODRemittanceSerializer,
    PaymentLinkSerializer,
    PaymentSerializer,
    RefundSerializer,
)


class PaymentViewSet(viewsets.ModelViewSet):
    serializer_class = PaymentSerializer
    filterset_fields = ['status', 'method', 'gateway']
    search_fields = ['gateway_ref']
    ordering_fields = ['created_at', 'amount_paise']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsFinanceOrAbove()]

    def get_queryset(self):
        return Payment.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class RefundViewSet(viewsets.ModelViewSet):
    serializer_class = RefundSerializer
    filterset_fields = ['status', 'payment']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsFinanceOrAbove()]

    def get_queryset(self):
        return Refund.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class PaymentLinkViewSet(viewsets.ModelViewSet):
    serializer_class = PaymentLinkSerializer
    filterset_fields = ['gateway']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsFinanceOrAbove()]

    def get_queryset(self):
        return PaymentLink.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class CODRemittanceViewSet(viewsets.ModelViewSet):
    serializer_class = CODRemittanceSerializer
    filterset_fields = ['status', 'carrier']
    search_fields = ['awb', 'remittance_ref']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsFinanceOrAbove()]

    def get_queryset(self):
        return CODRemittance.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)
