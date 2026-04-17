"""
Celery tasks for AI-powered ticket pre-analysis.
Every operational exception triggers one of these tasks.
"""

import logging

from celery import shared_task

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=2)
def analyse_ticket(self, ticket_id: str):
    """
    AI pre-analysis for a ticket.
    1. Load ticket + context
    2. Build prompt from ticket type
    3. Submit ZeronTask for inference
    4. Update ticket with AI verdict
    5. Auto-escalate if confidence < 60%
    """
    try:
        from apps.nexus_tickets.models import Ticket, TicketContext
        from apps.nexus_tickets.services.prompts import get_prompt_for_type
        from apps.nexus_zeron.models import ZeronTask

        ticket = Ticket.objects.all_tenants().get(id=ticket_id)
        context = TicketContext.objects.all_tenants().filter(ticket=ticket).first()
        context_data = context.context_json if context else {}

        # Get prompt for this ticket type
        prompt_config = get_prompt_for_type(ticket.type)

        # Create a ZeronTask for the inference
        task_type_map = {
            'NDR': 'ndr_analysis',
            'RETURN': 'return_analysis',
            'FRAUD': 'fraud_analysis',
            'INVENTORY': 'inventory_alert',
            'RECONCILIATION': 'reconciliation_root_cause',
            'SLA': 'sla_alert',
            'COMPLAINT': 'complaint_analysis',
            'QUALITY': 'quality_check_text',
        }

        zeron_task = ZeronTask.objects.create(
            tenant=ticket.tenant,
            task_type=task_type_map.get(ticket.type, 'complaint_analysis'),
            input_json=context_data,
            provider='OLLAMA',
            model='pending',
            status='PENDING',
        )

        ticket.zeron_task = zeron_task
        ticket.save(update_fields=['zeron_task', 'updated_at'])

        # Run inference synchronously within this task
        from apps.nexus_zeron.services.rate_limiter import check_rate_limit, record_usage
        from apps.nexus_zeron.services.router import run_inference

        allowed, reason = check_rate_limit(ticket.tenant)
        if not allowed:
            zeron_task.status = 'RATE_LIMITED'
            zeron_task.error_message = reason
            zeron_task.save(update_fields=['status', 'error_message', 'updated_at'])
            ticket.status = 'PENDING_REVIEW'
            ticket.save(update_fields=['status', 'updated_at'])
            return

        # Format the user input
        try:
            user_input = prompt_config['user_template'].format(**context_data)
        except (KeyError, IndexError):
            user_input = str(context_data)

        result = run_inference(
            task_type=task_type_map.get(ticket.type, 'complaint_analysis'),
            system_prompt=prompt_config['system_prompt'],
            user_input=user_input,
        )

        # Update ZeronTask
        zeron_task.output_json = result.output if isinstance(result.output, dict) else {'raw': str(result.output)}
        zeron_task.provider = result.provider
        zeron_task.model = result.model
        zeron_task.tokens_in = result.tokens_in
        zeron_task.tokens_out = result.tokens_out
        zeron_task.latency_ms = result.latency_ms
        zeron_task.status = 'COMPLETED' if result.success else 'FAILED'
        zeron_task.error_message = result.error
        zeron_task.save()

        if result.success:
            record_usage(ticket.tenant, result.tokens_in + result.tokens_out)

        # Update ticket with AI results
        output = result.output if isinstance(result.output, dict) else {}
        ticket.ai_verdict = output.get('verdict', '')
        ticket.ai_confidence = output.get('confidence', 0)
        ticket.ai_reasoning = output.get('reasoning', '')
        ticket.ai_flags_json = output.get('flags', [])

        # Auto-action on high confidence
        if ticket.ai_confidence >= 90 and ticket.ai_verdict:
            _auto_action_ticket(ticket)

        # Auto-escalate on low confidence
        elif ticket.ai_confidence < 60 and ticket.status == 'AI_PROCESSED':
            ticket.status = 'ESCALATED'
            ticket.save(update_fields=['status', 'updated_at'])
            logger.info('Ticket %s auto-escalated (confidence=%d)', ticket_id, ticket.ai_confidence)

        # Index resolved ticket for future RAG context
        try:
            from apps.nexus_zeron.tasks import index_ticket_for_rag

            index_ticket_for_rag.delay(str(ticket.id), str(ticket.tenant_id))
        except ImportError:
            pass

        logger.info(
            "Ticket %s analysed: type=%s verdict=%s confidence=%d status=%s",
            ticket_id, ticket.type, ticket.ai_verdict,
            ticket.ai_confidence, ticket.status,
        )

    except Exception as exc:
        logger.exception("Ticket analysis failed for %s", ticket_id)
        try:
            ticket = Ticket.objects.all_tenants().get(id=ticket_id)
            ticket.status = 'PENDING_REVIEW'
            ticket.save(update_fields=['status', 'updated_at'])
        except Exception:
            pass
        raise self.retry(exc=exc, countdown=30)


def _auto_action_ticket(ticket) -> None:
    """Auto-close or auto-approve high-confidence AI verdicts (≥90%)."""
    from django.utils import timezone

    try:
        verdict = ticket.ai_verdict.upper()
        if verdict in ('REATTEMPT', 'VALID', 'APPROVE') and ticket.type in ('NDR', 'RETURN'):
            ticket.status = 'CONFIRMED'
            ticket.operator_action = f'Auto-confirmed by Zeron AI (confidence={ticket.ai_confidence}%)'
        elif verdict in ('RTO', 'INVALID', 'REJECT') and ticket.ai_confidence >= 95:
            ticket.status = 'CONFIRMED'
            ticket.operator_action = f'Auto-confirmed rejection by Zeron AI (confidence={ticket.ai_confidence}%)'
        else:
            ticket.status = 'PENDING_REVIEW'

        ticket.save(update_fields=['status', 'operator_action', 'updated_at'])
    except Exception:
        logger.exception('_auto_action_ticket failed for %s', ticket.id)
