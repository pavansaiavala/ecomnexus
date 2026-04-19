import logging

from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.nexus_core.permissions import IsNexusAuthenticated
from apps.nexus_logistics.models import NDR, Carrier, CarrierRoutingRule, Manifest, Shipment, RateCard
from apps.nexus_logistics.serializers import (
    CarrierListSerializer,
    CarrierRoutingRuleSerializer,
    CarrierSerializer,
    LabelGenerateSerializer,
    ManifestCreateSerializer,
    ManifestDetailSerializer,
    ManifestSerializer,
    NDRActionSerializer,
    NDRLiteSerializer,
    NDRSerializer,
    RateCardSerializer,
    ServiceabilityCheckSerializer,
    ShipmentSerializer,
)
from apps.nexus_logistics.services.carrier_router import CarrierRouter
from apps.nexus_logistics.services.label_service import LabelService, LabelServiceError
from apps.nexus_logistics.services.manifest_service import ManifestService, ManifestServiceError
from apps.nexus_logistics.services.ndr_engine import NDREngine, NDREngineError

logger = logging.getLogger(__name__)


class CarrierViewSet(viewsets.ModelViewSet):
    """API for managing carriers."""
    permission_classes = [IsNexusAuthenticated]
    serializer_class = CarrierSerializer

    def get_queryset(self):
        return Carrier.objects.filter(tenant=self.request.tenant)

    def get_serializer_class(self):
        if self.action == 'list':
            return CarrierListSerializer
        return CarrierSerializer

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.tenant)

    @action(detail=False, methods=['post'])
    def serviceability(self, request):
        """Check serviceability for a pincode."""
        serializer = ServiceabilityCheckSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        pincode = serializer.validated_data['pincode']
        cod = serializer.validated_data['cod']
        weight_g = serializer.validated_data['weight_g']

        carriers = CarrierRouter.check_serviceability(request.tenant, pincode, cod)

        # Add cost estimates
        for carrier_info in carriers:
            carrier = Carrier.objects.get(id=carrier_info['carrier_id'])
            cost = CarrierRouter.estimate_shipping_cost(carrier, weight_g, cod)
            carrier_info['estimated_cost_paise'] = cost['total_paise']

        return Response(carriers)


class ShipmentViewSet(viewsets.ModelViewSet):
    """API for managing shipments."""
    permission_classes = [IsNexusAuthenticated]
    serializer_class = ShipmentSerializer
    filterset_fields = ['status', 'carrier', 'shipment_type']
    search_fields = ['awb', 'order__order_number']

    def get_queryset(self):
        return Shipment.objects.filter(
            tenant=self.request.tenant
        ).select_related('carrier', 'order').prefetch_related('events')

    @action(detail=False, methods=['post'])
    def generate_label(self, request):
        """Generate shipping label."""
        serializer = LabelGenerateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            shipment = Shipment.objects.get(
                id=serializer.validated_data['shipment_id'],
                tenant=request.tenant
            )
            result = LabelService.generate_label(shipment)
            return Response(result)
        except Shipment.DoesNotExist:
            return Response(
                {'error': 'Shipment not found'},
                status=status.HTTP_404_NOT_FOUND
            )
        except LabelServiceError as e:
            return Response(
                {'error': str(e)},
                status=status.HTTP_400_BAD_REQUEST
            )

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        """Cancel shipment with carrier."""
        shipment = self.get_object()
        success = LabelService.cancel_shipment(shipment)
        if success:
            return Response({'status': 'cancelled'})
        return Response(
            {'error': 'Failed to cancel shipment'},
            status=status.HTTP_400_BAD_REQUEST
        )

    @action(detail=True, methods=['get'])
    def track(self, request, pk=None):
        """Get tracking updates."""
        from apps.nexus_logistics.tasks import sync_shipment_tracking

        shipment = self.get_object()
        sync_shipment_tracking.delay(str(shipment.id), str(request.tenant.id))
        return Response({'status': 'sync_queued'})

    @action(detail=True, methods=['get'])
    def label(self, request, pk=None):
        """Get label URL."""
        shipment = self.get_object()
        if not shipment.label_url:
            return Response(
                {'error': 'Label not generated yet'},
                status=status.HTTP_404_NOT_FOUND
            )
        return Response({
            'label_url': shipment.label_url,
            'awb': shipment.awb,
        })


class ManifestViewSet(viewsets.ModelViewSet):
    """API for managing manifests."""
    permission_classes = [IsNexusAuthenticated]

    def get_serializer_class(self):
        if self.action == 'retrieve':
            return ManifestDetailSerializer
        if self.action == 'create':
            return ManifestCreateSerializer
        return ManifestSerializer

    def get_queryset(self):
        return Manifest.objects.filter(
            tenant=self.request.tenant
        ).select_related('carrier').prefetch_related('shipments')

    def create(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        data = serializer.validated_data

        try:
            carrier = Carrier.objects.get(
                id=data['carrier_id'],
                tenant=request.tenant
            )
            manifest = ManifestService.create_manifest(
                tenant=request.tenant,
                carrier=carrier,
                shipment_ids=[str(sid) for sid in data['shipment_ids']],
                pickup_date=data.get('pickup_date'),
                pickup_address=data.get('pickup_address'),
                created_by=request.user,
            )
            return Response(
                ManifestSerializer(manifest).data,
                status=status.HTTP_201_CREATED
            )
        except Carrier.DoesNotExist:
            return Response(
                {'error': 'Carrier not found'},
                status=status.HTTP_404_NOT_FOUND
            )
        except ManifestServiceError as e:
            return Response(
                {'error': str(e)},
                status=status.HTTP_400_BAD_REQUEST
            )

    @action(detail=True, methods=['post'])
    def close(self, request, pk=None):
        """Close manifest for pickup."""
        manifest = self.get_object()
        try:
            ManifestService.close_manifest(manifest, request.user)
            return Response({'status': 'closed'})
        except ManifestServiceError as e:
            return Response(
                {'error': str(e)},
                status=status.HTTP_400_BAD_REQUEST
            )

    @action(detail=True, methods=['post'])
    def mark_picked_up(self, request, pk=None):
        """Mark manifest as picked up."""
        manifest = self.get_object()
        pickup_ref = request.data.get('pickup_reference', '')
        try:
            ManifestService.mark_picked_up(manifest, pickup_ref)
            return Response({'status': 'picked_up'})
        except ManifestServiceError as e:
            return Response(
                {'error': str(e)},
                status=status.HTTP_400_BAD_REQUEST
            )


class NDRViewSet(viewsets.ModelViewSet):
    """API for managing NDRs (Non-Delivery Reports)."""
    permission_classes = [IsNexusAuthenticated]

    def get_serializer_class(self):
        if self.action == 'list':
            return NDRLiteSerializer
        return NDRSerializer

    def get_queryset(self):
        return NDR.objects.filter(
            tenant=self.request.tenant
        ).select_related('shipment__order', 'resolved_by')

    @action(detail=True, methods=['post'])
    def perform_action(self, request, pk=None):
        """Perform action on NDR."""
        ndr = self.get_object()
        serializer = NDRActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        action_name = serializer.validated_data['action']
        notes = serializer.validated_data.get('notes', '')

        try:
            if action_name == 'schedule_reattempt':
                NDREngine.schedule_reattempt(
                    ndr,
                    serializer.validated_data.get('reattempt_date'),
                    serializer.validated_data.get('reattempt_timeslot', '')
                )
            elif action_name == 'convert_to_rto':
                NDREngine.convert_to_rto(ndr, request.user)
            elif action_name == 'resolve':
                NDREngine.resolve_ndr(ndr, request.user, notes)

            return Response({'status': 'success'})
        except NDREngineError as e:
            return Response(
                {'error': str(e)},
                status=status.HTTP_400_BAD_REQUEST
            )

    @action(detail=False, methods=['get'])
    def stats(self, request):
        """Get NDR statistics."""
        stats = NDREngine.get_ndr_stats(request.tenant)
        return Response(stats)


class CarrierRoutingRuleViewSet(viewsets.ModelViewSet):
    """API for managing carrier routing rules."""
    permission_classes = [IsNexusAuthenticated]
    serializer_class = CarrierRoutingRuleSerializer

    def get_queryset(self):
        return CarrierRoutingRule.objects.filter(
            tenant=self.request.tenant
        ).select_related('carrier')

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.tenant)


class CarrierWebhookView(APIView):
    """
    Receive webhooks from carriers.
    Secured by HMAC-SHA256 signature verification (no auth, public endpoint).
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request, carrier_code):
        import logging as _log
        from apps.nexus_logistics.tasks import process_carrier_webhook
        from apps.nexus_logistics.services.webhook_verifier import (
            verify_carrier_webhook, WebhookVerificationError,
        )

        webhook_log = _log.getLogger('nexus.webhooks')

        # Get tenant from header
        tenant_header = request.headers.get('X-Nexus-Tenant')
        if not tenant_header:
            return Response(
                {'error': 'X-Nexus-Tenant header required'},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            from apps.nexus_core.models import Tenant
            tenant = Tenant.objects.get(schema_name=tenant_header)
        except Tenant.DoesNotExist:
            return Response(
                {'error': 'Invalid tenant'},
                status=status.HTTP_404_NOT_FOUND
            )

        # HMAC verification — reject unsigned / invalid webhooks
        try:
            verify_carrier_webhook(
                carrier_code=carrier_code,
                tenant=tenant,
                headers=dict(request.headers),
                raw_body=request.body or b'',
            )
        except WebhookVerificationError as exc:
            webhook_log.warning(
                'Carrier webhook rejected: carrier=%s tenant=%s reason=%s',
                carrier_code, tenant.pk, exc,
            )
            return Response(
                {'error': {'code': 'SIGNATURE_INVALID', 'message': str(exc)}},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        # Process webhook async
        process_carrier_webhook.delay(
            carrier_code.upper(),
            str(tenant.id),
            request.data
        )

        return Response({'status': 'received'})


class RateCardViewSet(viewsets.ModelViewSet):
    """CRUD for carrier rate cards."""
    serializer_class = RateCardSerializer
    permission_classes = [IsNexusAuthenticated]
    filterset_fields   = ['carrier', 'zone', 'service_type', 'is_active']

    def get_queryset(self):
        return RateCard.objects.filter(tenant=self.request.tenant).select_related('carrier')

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.tenant, created_by=self.request.user)


class ControlTowerView(APIView):
    """
    GET /api/logistics/control-tower/
    Aggregate view: active shipments, SLA breaches, NDR count, carrier performance.
    """
    permission_classes = [IsNexusAuthenticated]

    def get(self, request):
        from django.db.models import Count, Q
        from django.utils import timezone
        from datetime import timedelta

        tenant = request.tenant
        ACTIVE = ['CREATED','LABEL_GENERATED','PICKUP_SCHEDULED','PICKED_UP','IN_TRANSIT','OUT_FOR_DELIVERY']
        active_qs = Shipment.objects.filter(tenant=tenant, status__in=ACTIVE)

        today = timezone.now().date()
        return Response({
            'total_active_shipments': active_qs.count(),
            'out_for_delivery':       active_qs.filter(status='OUT_FOR_DELIVERY').count(),
            'pending_ndr':            NDR.objects.filter(tenant=tenant, status='OPEN').count(),
            'rto_count_today':        Shipment.objects.filter(
                                          tenant=tenant, status='RTO_INITIATED',
                                          updated_at__date=today
                                      ).count(),
            'delivered_today':        Shipment.objects.filter(
                                          tenant=tenant, status='DELIVERED',
                                          delivered_at__date=today
                                      ).count(),
            'carrier_breakdown':      dict(
                                          active_qs.values('carrier__code')
                                          .annotate(count=Count('id'))
                                          .values_list('carrier__code', 'count')
                                      ),
        })
