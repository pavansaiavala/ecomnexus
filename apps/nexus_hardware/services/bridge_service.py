"""
BridgeService — manages hardware bridge agent communication.
Extracted from tasks.py for testability.
"""
import json
import logging

logger = logging.getLogger(__name__)


class BridgeService:

    @classmethod
    def dispatch_print_job(cls, tenant, print_job) -> bool:
        """
        Publish a print job to the bridge agent's Redis channel.
        Returns True if published, False if Redis unavailable.
        """
        message = json.dumps({
            'job_id':    str(print_job.id),
            'job_type':  print_job.job_type,
            'device_id': str(print_job.device_id),
            'payload':   print_job.payload,
        })
        channel_key = f'bridge:{print_job.device.store}:print_jobs'
        try:
            from django.core.cache import caches
            redis_client = caches['default'].client.get_client()
            subscribers  = redis_client.publish(channel_key, message)
            return subscribers > 0
        except Exception as exc:
            logger.error('BridgeService.dispatch_print_job failed: %s', exc)
            return False

    @classmethod
    def mark_agent_heartbeat(cls, agent) -> None:
        """Update bridge agent last_heartbeat_at and is_online=True."""
        from django.utils import timezone
        agent.is_online          = True
        agent.last_heartbeat_at  = timezone.now()
        agent.save(update_fields=['is_online', 'last_heartbeat_at', 'updated_at'])

    @classmethod
    def get_offline_agents(cls, tenant, stale_minutes: int = 3):
        """Return BridgeAgent queryset of agents that haven't heartbeated recently."""
        from apps.nexus_hardware.models import BridgeAgent
        from django.utils import timezone
        from datetime import timedelta

        cutoff = timezone.now() - timedelta(minutes=stale_minutes)
        return BridgeAgent.objects.filter(
            tenant=tenant, is_online=True, last_heartbeat_at__lt=cutoff,
        )
