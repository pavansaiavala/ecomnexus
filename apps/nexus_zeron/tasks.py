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
        prompt = (
            ZeronPrompt.objects.all_tenants()
            .filter(
                tenant=task.tenant,
                task_type=task.task_type,
                is_active=True,
            )
            .order_by('-version')
            .first()
        )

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
            zeron_task_id,
            result.provider,
            result.model,
            result.tokens_in + result.tokens_out,
            result.latency_ms,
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


@shared_task(bind=True, max_retries=2)
def index_order_for_rag(self, order_id: str, tenant_id: str):
    """Index an order into ChromaDB after creation/update."""
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_orders.models import Order
        from apps.nexus_zeron.indexing import index_order

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
        order = Order.objects.get(id=order_id, tenant=tenant)
        index_order(order)
        logger.info('RAG: indexed order %s', order_id)
    except Exception as exc:
        logger.exception('index_order_for_rag failed: %s', order_id)
        raise self.retry(exc=exc, countdown=120)


@shared_task(bind=True, max_retries=2)
def index_product_for_rag(self, product_id: str, tenant_id: str):
    """Index a product into ChromaDB after creation/update."""
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_products.models import Product
        from apps.nexus_zeron.indexing import index_product

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
        product = Product.objects.get(id=product_id, tenant=tenant)
        index_product(product)
    except Exception as exc:
        logger.exception('index_product_for_rag failed: %s', product_id)
        raise self.retry(exc=exc, countdown=120)


@shared_task(bind=True, max_retries=2)
def index_ticket_for_rag(self, ticket_id: str, tenant_id: str):
    """Index a ticket into ChromaDB after creation/update."""
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_tickets.models import Ticket
        from apps.nexus_zeron.indexing import index_ticket

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
        ticket = Ticket.objects.get(id=ticket_id, tenant=tenant)
        index_ticket(ticket)
    except Exception as exc:
        logger.exception('index_ticket_for_rag failed: %s', ticket_id)
        raise self.retry(exc=exc, countdown=120)


@shared_task
def bulk_reindex_tenant(tenant_id: str):
    """
    Full reindex of all orders, products, and tickets for a tenant.
    Called manually or on tenant onboarding.
    """
    from apps.nexus_core.managers import set_current_tenant
    from apps.nexus_core.models import Tenant

    try:
        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        from apps.nexus_orders.models import Order
        from apps.nexus_products.models import Product
        from apps.nexus_tickets.models import Ticket

        orders = Order.objects.filter(tenant=tenant, is_deleted=False).values_list('id', flat=True)
        products = Product.objects.filter(tenant=tenant, is_deleted=False).values_list('id', flat=True)
        tickets = Ticket.objects.filter(tenant=tenant, is_deleted=False).values_list('id', flat=True)

        for oid in orders:
            index_order_for_rag.delay(str(oid), tenant_id)
        for pid in products:
            index_product_for_rag.delay(str(pid), tenant_id)
        for tid in tickets:
            index_ticket_for_rag.delay(str(tid), tenant_id)

        logger.info(
            'bulk_reindex_tenant: queued %d orders, %d products, %d tickets for tenant %s',
            len(orders),
            len(products),
            len(tickets),
            tenant_id,
        )
    except Exception as exc:
        logger.exception('bulk_reindex_tenant failed for %s: %s', tenant_id, exc)
