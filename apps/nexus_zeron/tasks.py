"""
Celery tasks for async AI inference.
All AI work runs through these tasks — never called synchronously from views.
"""

import logging

from celery import shared_task

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=2)
def run_zeron_task(self, zeron_task_id: str):
    """
    Execute an AI inference task asynchronously.
    1. Load the ZeronTask record
    2. Check rate limits
    3. Load the active prompt for the task type
    4. Route to correct provider
    5. Store result and usage
    """
    try:
        from apps.nexus_zeron.models import ZeronPrompt, ZeronTask
        from apps.nexus_zeron.services.rate_limiter import check_rate_limit, record_usage
        from apps.nexus_zeron.services.router import run_inference

        task = ZeronTask.objects.all_tenants().get(id=zeron_task_id)
        task.status = 'RUNNING'
        task.save(update_fields=['status', 'updated_at'])

        # Rate limit check
        allowed, reason = check_rate_limit(task.tenant)
        if not allowed:
            task.status = 'RATE_LIMITED'
            task.error_message = reason
            task.save(update_fields=['status', 'error_message', 'updated_at'])
            logger.warning("Rate limited: tenant=%s reason=%s", task.tenant_id, reason)
            return

        # Load active prompt
        prompt = ZeronPrompt.objects.all_tenants().filter(
            tenant=task.tenant,
            task_type=task.task_type,
            is_active=True,
        ).order_by('-version').first()

        system_prompt = prompt.system_prompt if prompt else 'You are a helpful assistant.'
        user_template = prompt.user_template if prompt else '{input}'

        # Format user input from template
        input_data = task.input_json or {}
        try:
            user_input = user_template.format(**input_data)
        except (KeyError, IndexError):
            user_input = str(input_data)

        if prompt:
            task.prompt = prompt

        # Run inference via router
        result = run_inference(
            task_type=task.task_type,
            system_prompt=system_prompt,
            user_input=user_input,
        )

        # Update task with results
        task.output_json = result.output if isinstance(result.output, dict) else {'raw': str(result.output)}
        task.provider = result.provider
        task.model = result.model
        task.tokens_in = result.tokens_in
        task.tokens_out = result.tokens_out
        task.latency_ms = result.latency_ms
        task.status = 'COMPLETED' if result.success else 'FAILED'
        task.error_message = result.error
        task.save()

        # Record usage for rate limiting
        if result.success:
            record_usage(task.tenant, result.tokens_in + result.tokens_out)

        logger.info(
            "ZeronTask %s completed: provider=%s model=%s tokens=%d latency=%dms",
            zeron_task_id, result.provider, result.model,
            result.tokens_in + result.tokens_out, result.latency_ms,
        )

    except Exception as exc:
        logger.exception("ZeronTask %s failed", zeron_task_id)
        try:
            task = ZeronTask.objects.all_tenants().get(id=zeron_task_id)
            task.status = 'FAILED'
            task.error_message = str(exc)
            task.save(update_fields=['status', 'error_message', 'updated_at'])
        except Exception:
            pass
        raise self.retry(exc=exc, countdown=30)
