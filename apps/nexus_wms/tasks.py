"""
WMS Celery Tasks — Phase 6.

Tasks:
- plan_waves: Run every 15 minutes to consolidate orders into waves for batch picking.
"""

import logging

from celery import shared_task

from apps.nexus_core.models import Tenant

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def plan_waves(self):
    """
    Run wave planner for all tenants.
    Called by Celery Beat every 15 minutes.
    """
    try:
        from apps.nexus_wms.services.wave_planner import WavePlanner

        # Iterate over all tenants
        for tenant in Tenant.objects.filter(is_active=True):
            try:
                assigned_count = WavePlanner.plan_waves_for_tenant(tenant)
                if assigned_count > 0:
                    logger.info(
                        f"WavePlanner: assigned {assigned_count} tasks to waves for tenant {tenant.name}"
                    )
            except Exception as exc:
                logger.exception(
                    f"WavePlanner failed for tenant {tenant.name}: {exc}"
                )

    except Exception as exc:
        logger.exception(f"Error in plan_waves: {exc}")
        raise self.retry(exc=exc, countdown=60)
