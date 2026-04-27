from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from django.utils import timezone

from apps.nexus_core.permissions import IsWarehouseOperatorOrAbove, IsPluginActive

from .models import ClickCollectOrder, POSSale, POSSession
from .serializers import ClickCollectOrderSerializer, POSSaleSerializer, POSSessionSerializer

POS_PERMS = [IsWarehouseOperatorOrAbove, IsPluginActive.for_plugin('POS')]


class POSSessionViewSet(viewsets.ModelViewSet):
    serializer_class = POSSessionSerializer
    permission_classes = POS_PERMS
    filterset_fields = ['store']

    def get_queryset(self):
        return POSSession.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(
            tenant=self.request.nexus_tenant,
            operator=self.request.user,
            created_by=self.request.user,
        )

    @action(detail=True, methods=['post'], url_path='close')
    def close(self, request, pk=None):
        """POST /api/pos/sessions/:id/close/ — close session and reconcile cash."""
        session = self.get_object()
        if session.closed_at:
            return Response({'error': 'Session already closed'}, status=400)
        cash_closing = int(request.data.get('cash_closing_paise', 0))
        from apps.nexus_pos.tasks import close_pos_session
        close_pos_session.delay(str(session.id), str(request.nexus_tenant.id), cash_closing)
        return Response({'status': 'closing_queued'})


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

    @action(detail=True, methods=['post'], url_path='generate-otp')
    def generate_otp(self, request, pk=None):
        """POST /api/pos/click-collect/:id/generate-otp/ — generate and send OTP."""
        cc = self.get_object()
        from apps.nexus_pos.tasks import generate_click_collect_otp
        generate_click_collect_otp.delay(str(cc.id), str(request.nexus_tenant.id))
        return Response({'status': 'otp_queued'})

    @action(detail=True, methods=['post'], url_path='verify-otp')
    def verify_otp(self, request, pk=None):
        """POST /api/pos/click-collect/:id/verify-otp/ — verify OTP and mark collected."""
        cc = self.get_object()
        submitted_otp = str(request.data.get('otp', '')).strip()
        if not cc.collection_otp:
            return Response({'error': 'No OTP generated'}, status=400)
        if submitted_otp != cc.collection_otp:
            return Response({'error': 'Invalid OTP'}, status=400)
        cc.collected_at = timezone.now()
        cc.save(update_fields=['collected_at', 'updated_at'])
        return Response({'status': 'COLLECTED', 'collected_at': cc.collected_at})
