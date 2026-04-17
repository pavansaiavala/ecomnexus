from rest_framework import viewsets
from rest_framework.views import APIView
from rest_framework.response import Response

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


class DeliverySlotAvailabilityView(APIView):
    """
    GET /api/fast-commerce/slot-availability/?zone=<zone_id>&date=YYYY-MM-DD
    Returns available slots for a zone and date.
    """
    permission_classes = [IsPluginActive.for_plugin('FAST_COMMERCE')]

    def get(self, request):
        zone_id  = request.query_params.get('zone')
        date_str = request.query_params.get('date')
        if not zone_id or not date_str:
            return Response({'error': 'zone and date required'}, status=400)
        try:
            from datetime import date
            target_date = date.fromisoformat(date_str)
        except ValueError:
            return Response({'error': 'Invalid date format. Use YYYY-MM-DD'}, status=400)

        slots = DeliverySlot.objects.filter(
            tenant=request.nexus_tenant, zone_id=zone_id,
            date=target_date, is_active=True,
        ).order_by('start_time')

        data = [{
            'id':            str(s.id),
            'start_time':    s.start_time.strftime('%H:%M'),
            'end_time':      s.end_time.strftime('%H:%M'),
            'available':     s.available_slots,
            'is_full':       s.is_full,
        } for s in slots]

        return Response({'zone_id': zone_id, 'date': date_str, 'slots': data})
