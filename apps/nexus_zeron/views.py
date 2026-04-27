from django.db import models
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.nexus_core.permissions import IsNexusAuthenticated, IsOpsManagerOrAbove, IsSuperAdmin

from .models import AIDecisionLog, ZeronPrompt, ZeronTask
from .serializers import (
    AIDecisionLogSerializer,
    ZeronPromptSerializer,
    ZeronTaskCreateSerializer,
    ZeronTaskSerializer,
    ZeronUsageSerializer,
)
from .services.rate_limiter import get_usage
from .tasks import run_zeron_task

import logging

logger = logging.getLogger(__name__)


class ZeronTaskViewSet(viewsets.ModelViewSet):
    serializer_class = ZeronTaskSerializer
    filterset_fields = ['task_type', 'provider', 'status']
    ordering_fields = ['created_at', 'latency_ms']
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.action == 'list':
            return [IsNexusAuthenticated()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return ZeronTask.objects.filter(tenant=self.request.nexus_tenant)

    def create(self, request, *args, **kwargs):
        """Submit a new AI task for async processing."""
        serializer = ZeronTaskCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        task = ZeronTask.objects.create(
            tenant=request.nexus_tenant,
            created_by=request.user,
            task_type=serializer.validated_data['task_type'],
            input_json=serializer.validated_data['input_json'],
            provider='OLLAMA',  # Default, router will reassign
            model='pending',
            status='PENDING',
        )

        # Dispatch to Celery
        run_zeron_task.delay(str(task.id))

        return Response(
            ZeronTaskSerializer(task).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=False, methods=['get'], url_path='usage')
    def usage(self, request):
        """Get current AI usage stats for the tenant."""
        usage_data = get_usage(request.nexus_tenant)
        serializer = ZeronUsageSerializer(usage_data)
        return Response(serializer.data)


class ZeronPromptViewSet(viewsets.ModelViewSet):
    serializer_class = ZeronPromptSerializer
    permission_classes = [IsSuperAdmin]
    filterset_fields = ['task_type', 'is_active']

    def get_queryset(self):
        return ZeronPrompt.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class ZeronChatView(APIView):
    """
    POST /api/zeron/chat/
    Conversational Q&A using RAG over tenant data.
    Body: {"question": "Where is order NXS-2026-001234?"}
    Returns: {"answer": "...", "sources": [...], "task_id": "..."}
    """

    permission_classes = [IsNexusAuthenticated]

    def post(self, request):
        question = request.data.get('question', '').strip()
        if not question:
            return Response({'error': 'question is required'}, status=400)

        history = [
            {'role': msg['role'], 'content': msg['content']}
            for msg in request.data.get('history', [])
            if isinstance(msg, dict) and msg.get('role') in ('user', 'assistant') and msg.get('content')
        ]

        from apps.nexus_zeron.services.rate_limiter import check_rate_limit, record_usage

        allowed, reason = check_rate_limit(request.nexus_tenant)
        if not allowed:
            return Response({'error': reason}, status=429)

        # Create ZeronTask record for tracking
        task = ZeronTask.objects.create(
            tenant=request.nexus_tenant,
            created_by=request.user,
            task_type='zeron_chat',
            input_json={'question': question, 'history_turns': len(history)},
            provider='OLLAMA',
            model='llama3.1:8b',
            status='RUNNING',
        )

        # Execute RAG pipeline synchronously (chat needs immediate response)
        try:
            from apps.nexus_zeron.services.rag import ask_with_context

            result = ask_with_context(
                tenant_id=str(request.nexus_tenant.id),
                question=question,
                history=history,
                collection_types=['orders', 'products', 'tickets'],
                n_results=5,
            )
            task.output_json = result
            task.status = 'COMPLETED'
            task.save(update_fields=['output_json', 'status', 'updated_at'])

            # Rough token estimate: input (history + question + context) + output
            answer_text = result.get('answer', '')
            history_chars = sum(len(m['content']) for m in history)
            tokens_used = max(1, (len(question) + history_chars + len(answer_text)) // 4)
            record_usage(request.nexus_tenant, tokens_used)

            return Response({
                'answer': answer_text,
                'sources': result.get('sources', []),
                'task_id': str(task.id),
            })
        except Exception as exc:
            task.status = 'FAILED'
            task.error_message = str(exc)
            task.save(update_fields=['status', 'error_message', 'updated_at'])
            logger.exception('ZeronChat failed for tenant %s', request.nexus_tenant.id)
            return Response({'error': 'AI service unavailable'}, status=503)


class ZeronGrowthInsightsView(APIView):
    """
    GET /api/zeron/growth-insights/
    Gemini-powered sales intelligence analysis of tenant data.
    Returns: {"insights": [...], "opportunities": [...], "task_id": "..."}
    """

    permission_classes = [IsOpsManagerOrAbove]

    def get(self, request):
        from apps.nexus_zeron.services.rate_limiter import check_rate_limit

        allowed, reason = check_rate_limit(request.nexus_tenant)
        if not allowed:
            return Response({'error': reason}, status=429)

        # Build analytics snapshot
        tenant = request.nexus_tenant
        from django.db.models import Count, Sum
        from django.utils import timezone
        from datetime import timedelta

        last_30 = timezone.now() - timedelta(days=30)
        try:
            from apps.nexus_orders.models import Order, OrderStatus

            stats = Order.objects.filter(tenant=tenant, created_at__gte=last_30).aggregate(
                total_orders=Count('id'),
                total_revenue=Sum('grand_total_paise'),
                delivered=Count('id', filter=models.Q(status=OrderStatus.DELIVERED)),
                cancelled=Count('id', filter=models.Q(status=OrderStatus.CANCELLED)),
            )
        except Exception:
            stats = {}

        analytics_text = (
            f"Last 30 days: {stats.get('total_orders', 0)} orders, "
            f"₹{(stats.get('total_revenue') or 0) / 100:.2f} revenue, "
            f"{stats.get('delivered', 0)} delivered, "
            f"{stats.get('cancelled', 0)} cancelled."
        )

        task = ZeronTask.objects.create(
            tenant=tenant,
            created_by=request.user,
            task_type='campaign_copy',  # Uses Gemini
            input_json={'analytics': analytics_text},
            provider='GEMINI',
            model='gemini-2.0-flash',
            status='RUNNING',
        )

        from apps.nexus_zeron.services.router import run_inference

        result = run_inference(
            task_type='campaign_copy',
            system_prompt=(
                'You are a growth strategist for an ecommerce business. '
                'Analyse the provided business metrics and identify 3-5 actionable growth opportunities. '
                'Respond ONLY with valid JSON: '
                '{"insights": ["..."], "opportunities": [{"title": "...", "action": "...", "impact": "HIGH|MEDIUM|LOW"}], '
                '"summary": "..."}'
            ),
            user_input=f'Business metrics:\n{analytics_text}\n\nProvide growth insights and opportunities.',
        )

        task.output_json = result.output if isinstance(result.output, dict) else {'raw': str(result.output)}
        task.status = 'COMPLETED' if result.success else 'FAILED'
        task.save(update_fields=['output_json', 'status', 'updated_at'])

        if not result.success:
            return Response({'error': 'AI service unavailable'}, status=503)

        output = result.output if isinstance(result.output, dict) else {}
        return Response({
            'insights': output.get('insights', []),
            'opportunities': output.get('opportunities', []),
            'summary': output.get('summary', ''),
            'task_id': str(task.id),
        })


# ─────────────────────────────────────────────────────────────────
# AIDecisionLog ViewSet
# ─────────────────────────────────────────────────────────────────


class AIDecisionLogViewSet(viewsets.ModelViewSet):
    """
    Audit log of every AI decision point.

    GET    /api/zeron/decision-logs/          — list logs
    GET    /api/zeron/decision-logs/:id/      — retrieve log
    PATCH  /api/zeron/decision-logs/:id/      — record human decision outcome
    POST   /api/zeron/decision-logs/:id/resolve/ — mark as decided

    Logs are created automatically by AI tasks; only outcome fields
    are writable by operators.
    """
    serializer_class = AIDecisionLogSerializer
    filterset_fields = ['entity_type', 'decision_outcome']
    ordering_fields = ['created_at', 'decided_at']
    ordering = ['-created_at']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return AIDecisionLog.objects.filter(tenant=self.request.nexus_tenant).select_related('task')

    def perform_create(self, serializer):
        serializer.save(
            tenant=self.request.nexus_tenant,
            created_by=self.request.user,
        )

    @action(detail=True, methods=['post'])
    def resolve(self, request, pk=None):
        """
        Record a human decision on an AI suggestion.
        Body: { decision_outcome, operator_choice, operator_notes }
        """
        from django.utils import timezone as tz
        log = self.get_object()

        outcome = request.data.get('decision_outcome')
        valid_outcomes = [c[0] for c in AIDecisionLog.DECISION_OUTCOME_CHOICES]
        if outcome not in valid_outcomes:
            return Response(
                {'error': f'Invalid decision_outcome. Must be one of: {valid_outcomes}'},
                status=400,
            )

        log.decision_outcome = outcome
        log.operator = request.user
        log.operator_choice = request.data.get('operator_choice')
        log.operator_notes = request.data.get('operator_notes', '')
        log.decided_at = tz.now()
        log.save(update_fields=[
            'decision_outcome', 'operator', 'operator_choice',
            'operator_notes', 'decided_at', 'updated_at',
        ])

        return Response(AIDecisionLogSerializer(log).data)
