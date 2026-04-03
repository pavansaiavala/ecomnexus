from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.permissions import (
    IsNexusAuthenticated,
    IsOpsManagerOrAbove,
    IsSettingsAdmin,
)

from .models import (
    AutomationFlow,
    Campaign,
    CustomerLoyalty,
    LoyaltyProgram,
    LoyaltyTransaction,
    ReferralCode,
)
from .serializers import (
    AutomationFlowSerializer,
    CampaignListSerializer,
    CampaignSerializer,
    CustomerLoyaltySerializer,
    LoyaltyProgramSerializer,
    LoyaltyTransactionSerializer,
    ReferralCodeSerializer,
)
from .tasks import send_campaign


class LoyaltyProgramViewSet(viewsets.ModelViewSet):
    serializer_class = LoyaltyProgramSerializer
    permission_classes = [IsSettingsAdmin]

    def get_queryset(self):
        return LoyaltyProgram.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class CustomerLoyaltyViewSet(viewsets.ModelViewSet):
    serializer_class = CustomerLoyaltySerializer
    filterset_fields = ['tier']
    search_fields = ['customer__phone', 'customer__name']
    ordering_fields = ['points_balance', 'lifetime_points']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return CustomerLoyalty.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class LoyaltyTransactionViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = LoyaltyTransactionSerializer
    permission_classes = [IsNexusAuthenticated]
    filterset_fields = ['customer', 'type']
    ordering_fields = ['created_at']

    def get_queryset(self):
        return LoyaltyTransaction.objects.filter(tenant=self.request.nexus_tenant)


class CampaignViewSet(viewsets.ModelViewSet):
    serializer_class = CampaignSerializer
    filterset_fields = ['status', 'channel']
    search_fields = ['name']
    ordering_fields = ['created_at', 'scheduled_at', 'sent_count']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return Campaign.objects.filter(tenant=self.request.nexus_tenant)

    def get_serializer_class(self):
        if self.action == 'list':
            return CampaignListSerializer
        return CampaignSerializer

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=True, methods=['post'], url_path='schedule')
    def schedule(self, request, pk=None):
        """Schedule a draft campaign for sending."""
        campaign = self.get_object()
        if campaign.status != 'DRAFT':
            return Response(
                {'error': 'Only DRAFT campaigns can be scheduled'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        scheduled_at = request.data.get('scheduled_at')
        if not scheduled_at:
            return Response(
                {'error': 'scheduled_at is required'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        campaign.scheduled_at = scheduled_at
        campaign.status = 'SCHEDULED'
        campaign.save(update_fields=['scheduled_at', 'status', 'updated_at'])

        send_campaign.apply_async(
            args=[str(campaign.id)],
            eta=campaign.scheduled_at,
        )
        return Response(CampaignSerializer(campaign).data)

    @action(detail=True, methods=['post'], url_path='pause')
    def pause(self, request, pk=None):
        campaign = self.get_object()
        campaign.status = 'PAUSED'
        campaign.save(update_fields=['status', 'updated_at'])
        return Response(CampaignSerializer(campaign).data)


class AutomationFlowViewSet(viewsets.ModelViewSet):
    serializer_class = AutomationFlowSerializer
    permission_classes = [IsSettingsAdmin]
    filterset_fields = ['trigger_event', 'is_active']

    def get_queryset(self):
        return AutomationFlow.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=True, methods=['post'], url_path='toggle')
    def toggle(self, request, pk=None):
        """Activate or deactivate an automation flow."""
        flow = self.get_object()
        flow.is_active = not flow.is_active
        flow.save(update_fields=['is_active', 'updated_at'])
        return Response(AutomationFlowSerializer(flow).data)


class ReferralCodeViewSet(viewsets.ModelViewSet):
    serializer_class = ReferralCodeSerializer
    search_fields = ['code', 'customer__phone']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return ReferralCode.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)
