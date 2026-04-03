from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.models import AuditLog
from apps.nexus_core.permissions import IsNexusAuthenticated, IsOpsManagerOrAbove

from .models import AIOverride, Ticket, TicketContext
from .serializers import (
    AIOverrideSerializer,
    TicketConfirmSerializer,
    TicketCreateSerializer,
    TicketListSerializer,
    TicketOverrideSerializer,
    TicketSerializer,
)
from .tasks import analyse_ticket


class TicketViewSet(viewsets.ModelViewSet):
    serializer_class = TicketSerializer
    filterset_fields = ['type', 'priority', 'status']
    search_fields = ['reference_id', 'ai_verdict']
    ordering_fields = ['created_at', 'priority', 'ai_confidence']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return Ticket.objects.filter(tenant=self.request.nexus_tenant)

    def get_serializer_class(self):
        if self.action == 'list':
            return TicketListSerializer
        return TicketSerializer

    def create(self, request, *args, **kwargs):
        """Create a ticket and trigger AI pre-analysis."""
        serializer = TicketCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        ticket = Ticket.objects.create(
            tenant=request.nexus_tenant,
            created_by=request.user,
            type=serializer.validated_data['type'],
            priority=serializer.validated_data['priority'],
            reference_id=serializer.validated_data.get('reference_id', ''),
            status='PENDING_REVIEW',
        )

        # Store context if provided
        context_data = serializer.validated_data.get('context_json', {})
        if context_data:
            TicketContext.objects.create(
                tenant=request.nexus_tenant,
                ticket=ticket,
                context_json=context_data,
            )

        # Dispatch AI analysis
        analyse_ticket.delay(str(ticket.id))

        return Response(
            TicketSerializer(ticket).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=['post'], url_path='confirm')
    def confirm(self, request, pk=None):
        """Operator confirms AI verdict — one-click confirmation."""
        ticket = self.get_object()
        serializer = TicketConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        ticket.operator_action = serializer.validated_data['operator_action']
        ticket.status = 'CONFIRMED'
        ticket.resolved_at = timezone.now()
        ticket.resolved_by = request.user
        ticket.save()

        AuditLog.objects.create(
            tenant=request.nexus_tenant,
            user=request.user,
            action='UPDATE',
            model_name='Ticket',
            object_id=str(ticket.pk),
            after_json={'status': 'CONFIRMED', 'operator_action': ticket.operator_action},
        )

        return Response(TicketSerializer(ticket).data)

    @action(detail=True, methods=['post'], url_path='override')
    def override(self, request, pk=None):
        """Operator overrides AI verdict — logged for prompt improvement."""
        ticket = self.get_object()
        serializer = TicketOverrideSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        # Log the override for learning
        AIOverride.objects.create(
            tenant=request.nexus_tenant,
            ticket=ticket,
            original_verdict=ticket.ai_verdict,
            operator_choice=serializer.validated_data['operator_action'],
            reason=serializer.validated_data['override_reason'],
            created_by=request.user,
        )

        ticket.operator_action = serializer.validated_data['operator_action']
        ticket.override_reason = serializer.validated_data['override_reason']
        ticket.status = 'OVERRIDDEN'
        ticket.resolved_at = timezone.now()
        ticket.resolved_by = request.user
        ticket.save()

        AuditLog.objects.create(
            tenant=request.nexus_tenant,
            user=request.user,
            action='UPDATE',
            model_name='Ticket',
            object_id=str(ticket.pk),
            after_json={'status': 'OVERRIDDEN', 'override_reason': ticket.override_reason},
        )

        return Response(TicketSerializer(ticket).data)

    @action(detail=True, methods=['post'], url_path='escalate')
    def escalate(self, request, pk=None):
        """Manually escalate a ticket."""
        ticket = self.get_object()
        ticket.status = 'ESCALATED'
        ticket.priority = 'HIGH'
        ticket.save(update_fields=['status', 'priority', 'updated_at'])
        return Response(TicketSerializer(ticket).data)


class AIOverrideViewSet(viewsets.ReadOnlyModelViewSet):
    """Read-only access to AI overrides — used for prompt improvement analysis."""
    serializer_class = AIOverrideSerializer
    permission_classes = [IsOpsManagerOrAbove]
    filterset_fields = ['ticket__type']

    def get_queryset(self):
        return AIOverride.objects.filter(tenant=self.request.nexus_tenant)
