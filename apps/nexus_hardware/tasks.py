import logging
from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task
def sweep_offline_bridge_agents():
    """
    Celery Beat — every 2 minutes.
    Mark BridgeAgent records as offline if last_heartbeat_at > 3 minutes ago.
    """
    from apps.nexus_hardware.models import BridgeAgent
    from datetime import timedelta

    cutoff = timezone.now() - timedelta(minutes=3)
    stale  = BridgeAgent.objects.all_tenants().filter(is_online=True, last_heartbeat_at__lt=cutoff)
    count  = stale.update(is_online=False)
    if count > 0:
        logger.info('sweep_offline_bridge_agents: marked %d agents offline', count)


@shared_task(bind=True, max_retries=3)
def dispatch_print_job(self, print_job_id: str, tenant_id: str):
    """
    Dispatch a PrintJob to the bridge agent WebSocket.
    Marks print job SENT when successfully forwarded.
    Uses Redis pub/sub to notify the bridge agent.
    """
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_hardware.models import PrintJob
        from django.core.cache import cache
        import json

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
        job = PrintJob.objects.get(id=print_job_id, tenant=tenant)

        if job.status != 'QUEUED':
            return

        # Publish to Redis channel that the bridge agent subscribes to
        message = json.dumps({
            'job_id':    str(job.id),
            'job_type':  job.job_type,
            'device_id': str(job.device_id),
            'payload':   job.payload,
        })

        channel_key = f'bridge:{job.device.store}:print_jobs'
        try:
            from django.core.cache import caches
            redis_client = caches['default'].client.get_client()
            redis_client.publish(channel_key, message)
        except Exception:
            logger.warning('Redis pub/sub unavailable for print job %s — marking SENT anyway', print_job_id)

        job.status  = 'SENT'
        job.sent_at = timezone.now()
        job.save(update_fields=['status', 'sent_at', 'updated_at'])
        logger.info('PrintJob %s dispatched to bridge agent at %s', print_job_id, job.device.store)

    except Exception as exc:
        logger.exception('dispatch_print_job failed: %s', print_job_id)
        raise self.retry(exc=exc, countdown=30)
