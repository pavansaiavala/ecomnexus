from rest_framework import viewsets

from apps.nexus_core.permissions import IsOpsManagerOrAbove, IsPluginActive

from .models import DarkStore, DarkStoreInventory, DeliverySlot, HyperlocalZone
from .serializers import (
    DarkStoreInventorySerializer,
    DarkStoreSerializer,
    DeliverySlotSerializer,
    HyperlocalZoneSerializer,
)

FC_PERMS = [IsOpsManagerOrAbove, IsPluginActive.for_plugin('FAST_COMMERCE')]


class HyperlocalZoneViewSet(viewsets.ModelViewSet):
    serializer_class = HyperlocalZoneSerializer
    permission_classes = FC_PERMS
    filterset_fields = ['is_active', 'dark_store']

    def get_queryset(self):
        return HyperlocalZone.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class DeliverySlotViewSet(viewsets.ModelViewSet):
    serializer_class = DeliverySlotSerializer
    permission_classes = FC_PERMS
    filterset_fields = ['zone', 'date', 'is_active']

    def get_queryset(self):
        return DeliverySlot.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class DarkStoreViewSet(viewsets.ModelViewSet):
    serializer_class = DarkStoreSerializer
    permission_classes = FC_PERMS
    filterset_fields = ['city', 'is_active']
    search_fields = ['name', 'code']

    def get_queryset(self):
        return DarkStore.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class DarkStoreInventoryViewSet(viewsets.ModelViewSet):
    serializer_class = DarkStoreInventorySerializer
    permission_classes = FC_PERMS
    filterset_fields = ['dark_store', 'product']

    def get_queryset(self):
        return DarkStoreInventory.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)
