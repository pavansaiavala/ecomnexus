from rest_framework import viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.nexus_core.permissions import IsNexusAuthenticated, IsOpsManagerOrAbove, IsSettingsAdmin

from .models import NotificationLog, NotificationPreference, NotificationTemplate
from .serializers import (
    NotificationLogSerializer,
    NotificationPreferenceSerializer,
    NotificationTemplateSerializer,
)


class NotificationAnalyticsView(APIView):
    """
    GET /api/notifications/analytics/
    Query params:
      channel=WHATSAPP|SMS|EMAIL|PUSH
      event_type=ORDER_CONFIRMED|... (optional)
      days=7 (default)

    Returns delivery rate, failure rate, provider breakdown, top failing templates.
    """
    permission_classes = [IsOpsManagerOrAbove]

    def get(self, request):
        from django.db.models import Count, Q
        from django.utils import timezone
        from datetime import timedelta

        days = int(request.query_params.get('days', 7))
        channel = request.query_params.get('channel', '')
        event = request.query_params.get('event_type', '')

        since = timezone.now() - timedelta(days=days)
        qs = NotificationLog.objects.filter(
            tenant=request.nexus_tenant, created_at__gte=since,
        )

        if channel:
            qs = qs.filter(channel=channel.upper())
        if event:
            qs = qs.filter(template__event_type=event)

        # Aggregate stats
        total = qs.count()
        sent = qs.filter(status='SENT').count()
        failed = qs.filter(status='FAILED').count()
        pending = qs.filter(status='PENDING').count()

        delivery_rate = round(sent / total * 100, 1) if total > 0 else 0
        failure_rate = round(failed / total * 100, 1) if total > 0 else 0

        # By channel
        by_channel = list(
            qs.values('channel')
              .annotate(total=Count('id'), sent=Count('id', filter=Q(status='SENT')),
                        failed=Count('id', filter=Q(status='FAILED')))
              .order_by('channel')
        )

        # By provider
        by_provider = list(
            qs.values('provider')
              .annotate(total=Count('id'), failed=Count('id', filter=Q(status='FAILED')))
              .order_by('provider')
        )

        # Top failing templates
        top_failures = list(
            qs.filter(status='FAILED')
              .values('template__event_type')
              .annotate(failures=Count('id'))
              .order_by('-failures')[:5]
        )

        return Response({
            'period_days': days,
            'total': total,
            'sent': sent,
            'failed': failed,
            'pending': pending,
            'delivery_rate': delivery_rate,
            'failure_rate': failure_rate,
            'by_channel': by_channel,
            'by_provider': by_provider,
            'top_failures': top_failures,
        })


class NotificationTemplateViewSet(viewsets.ModelViewSet):
    serializer_class = NotificationTemplateSerializer
    filterset_fields = ['channel', 'event_type', 'is_active']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsSettingsAdmin()]

    def get_queryset(self):
        return NotificationTemplate.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class NotificationLogViewSet(viewsets.ReadOnlyModelViewSet):
    """
    GET /api/notifications/logs/ — paginated notification send history.
    Supports filtering by channel, status, template, date range.
    """
    permission_classes = [IsOpsManagerOrAbove]
    serializer_class = NotificationLogSerializer
    filterset_fields = ['channel', 'status', 'provider']
    search_fields = ['recipient_phone', 'recipient_email']
    ordering_fields = ['created_at']
    ordering = ['-created_at']

    def get_queryset(self):
        qs = NotificationLog.objects.filter(tenant=self.request.nexus_tenant)
        # Date range filter
        since = self.request.query_params.get('since')
        if since:
            try:
                from datetime import datetime
                qs = qs.filter(created_at__gte=datetime.fromisoformat(since))
            except ValueError:
                pass
        return qs


class NotificationPreferenceViewSet(viewsets.ModelViewSet):
    serializer_class = NotificationPreferenceSerializer
    filterset_fields = ['customer', 'channel', 'event_type']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return NotificationPreference.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)
