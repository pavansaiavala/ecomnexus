import logging

from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.viewsets import ModelViewSet, ReadOnlyModelViewSet

from .adapters.ondc import ONDCAdapter
from .adapters.tally import TallyAdapter
from .adapters.whatsapp import WhatsAppAdapter
from .models import IntegrationConfig, IntegrationLog
from .serializers import IntegrationConfigSerializer, IntegrationLogSerializer

logger = logging.getLogger('nexus.integrations')

_ADAPTER_MAP = {
    'TALLY': TallyAdapter,
    'WHATSAPP': WhatsAppAdapter,
    'ONDC': ONDCAdapter,
}


class IntegrationConfigViewSet(ModelViewSet):
    serializer_class = IntegrationConfigSerializer

    def get_queryset(self):
        return IntegrationConfig.objects.filter(
            tenant=self.request.user.tenant
        )

    def perform_create(self, serializer):
        serializer.save(
            tenant=self.request.user.tenant,
            created_by=self.request.user,
        )

    @action(detail=True, methods=['post'], url_path='test-connection')
    def test_connection(self, request, pk=None):
        """Instantiate the adapter and call health_check()."""
        integration = self.get_object()
        adapter_class = _ADAPTER_MAP.get(integration.integration_type)

        if adapter_class is None:
            return Response(
                {'error': f"No adapter available for {integration.integration_type}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        adapter = adapter_class(integration.config)
        result = adapter.health_check()
        return Response(result)


class IntegrationLogViewSet(ReadOnlyModelViewSet):
    serializer_class = IntegrationLogSerializer

    def get_queryset(self):
        qs = IntegrationLog.objects.filter(tenant=self.request.user.tenant)
        integration_type = self.request.query_params.get('integration_type')
        if integration_type:
            qs = qs.filter(integration_type=integration_type)
        return qs


class WhatsAppWebhookView(APIView):
    authentication_classes = []
    permission_classes = []

    def _get_adapter(self) -> WhatsAppAdapter:
        """Fetch the WhatsApp config from the public (shared) schema if available."""
        try:
            cfg = IntegrationConfig.objects.filter(
                integration_type='WHATSAPP', is_active=True
            ).first()
            config = cfg.config if cfg else {}
        except Exception:
            config = {}
        return WhatsAppAdapter(config)

    def get(self, request):
        """Handle Meta webhook verification challenge."""
        mode = request.query_params.get('hub.mode')
        token = request.query_params.get('hub.verify_token', '')
        challenge = request.query_params.get('hub.challenge', '')

        if mode != 'subscribe':
            return Response(
                {'error': 'Invalid mode'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        adapter = self._get_adapter()
        result = adapter.verify_webhook(token, challenge)
        if result is None:
            return Response(
                {'error': 'Verification failed'},
                status=status.HTTP_403_FORBIDDEN,
            )
        return Response(int(result) if result.isdigit() else result)

    def post(self, request):
        """Parse incoming WhatsApp messages and log them to IntegrationLog."""
        payload = request.data
        adapter = self._get_adapter()
        events = adapter.parse_webhook(payload)

        logs_created = 0
        for event in events:
            try:
                cfg = IntegrationConfig.objects.filter(
                    integration_type='WHATSAPP', is_active=True
                ).first()
                if cfg:
                    IntegrationLog.objects.create(
                        tenant=cfg.tenant,
                        integration_type='WHATSAPP',
                        direction='INBOUND',
                        event=event.get('type', 'message'),
                        payload=event,
                        response={},
                        status='SUCCESS',
                    )
                    logs_created += 1
            except Exception as exc:
                logger.error('WhatsApp webhook log creation failed', exc_info=exc)

        return Response({'received': True, 'events': len(events), 'logged': logs_created})
