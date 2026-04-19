from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.permissions import IsNexusAuthenticated, IsOpsManagerOrAbove

from .models import Customer, CustomerAddress, CustomerSegment
from .serializers import (
    CustomerAddressSerializer,
    CustomerListSerializer,
    CustomerSegmentSerializer,
    CustomerSerializer,
)


class CustomerViewSet(viewsets.ModelViewSet):
    serializer_class = CustomerSerializer
    throttle_scope = 'customer_create'
    filterset_fields = ['rfm_segment', 'source_channel']
    search_fields = ['phone', 'email', 'name']
    ordering_fields = ['name', 'created_at', 'lifetime_value', 'last_order_at']

    def get_throttles(self):
        if self.action == 'create':
            return super().get_throttles()
        return []

    def get_permissions(self):
        if self.action in ('list', 'retrieve', 'lookup'):
            return [IsNexusAuthenticated()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return Customer.objects.filter(tenant=self.request.nexus_tenant)

    def get_serializer_class(self):
        if self.action == 'list':
            return CustomerListSerializer
        return CustomerSerializer

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=False, methods=['get'], url_path='lookup')
    def lookup(self, request):
        """Phone-first customer lookup."""
        phone = request.query_params.get('phone')
        if not phone:
            return Response(
                {'error': 'phone query parameter is required'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            customer = self.get_queryset().get(phone=phone)
            return Response(CustomerSerializer(customer).data)
        except Customer.DoesNotExist:
            return Response(
                {'error': 'Customer not found'},
                status=status.HTTP_404_NOT_FOUND,
            )


class CustomerAddressViewSet(viewsets.ModelViewSet):
    serializer_class = CustomerAddressSerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return CustomerAddress.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class CustomerSegmentViewSet(viewsets.ModelViewSet):
    serializer_class = CustomerSegmentSerializer
    search_fields = ['name']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return CustomerSegment.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)
