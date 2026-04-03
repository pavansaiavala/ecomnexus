from rest_framework import viewsets

from apps.nexus_core.permissions import IsOpsManagerOrAbove, IsPluginActive

from .models import ClickCollectOrder, POSSale, POSSession
from .serializers import ClickCollectOrderSerializer, POSSaleSerializer, POSSessionSerializer

POS_PERMS = [IsOpsManagerOrAbove, IsPluginActive.for_plugin('POS')]


class POSSessionViewSet(viewsets.ModelViewSet):
    serializer_class = POSSessionSerializer
    permission_classes = POS_PERMS
    filterset_fields = ['store']

    def get_queryset(self):
        return POSSession.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class POSSaleViewSet(viewsets.ModelViewSet):
    serializer_class = POSSaleSerializer
    permission_classes = POS_PERMS
    filterset_fields = ['store', 'payment_method', 'session']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_queryset(self):
        return POSSale.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class ClickCollectOrderViewSet(viewsets.ModelViewSet):
    serializer_class = ClickCollectOrderSerializer
    permission_classes = POS_PERMS
    filterset_fields = ['store']

    def get_queryset(self):
        return ClickCollectOrder.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)
