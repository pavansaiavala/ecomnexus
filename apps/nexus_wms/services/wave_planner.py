"""
WavePlanner — wave consolidation for batch picking.

Phase 6 — Wave Planning (15-min cron task):
1. Fetch all CONFIRMED orders with carrier assigned and no wave_id.
2. Group by warehouse + priority.
3. For each group: create Wave record, assign max 50 orders per wave, set wave_id on PickTasks.
4. Orders tagged with wave_id are eligible for batch/zone/cluster picking strategies.

Trigger: plan_waves Celery Beat task (every 15 minutes).
"""

import logging

from django.utils import timezone

logger = logging.getLogger(__name__)


class WavePlanner:

    ORDERS_PER_WAVE = 50

    @classmethod
    def plan_waves_for_tenant(cls, tenant) -> int:
        """
        Main entry point. Called by Celery Beat every 15 minutes.
        Returns count of PickTasks assigned to new waves.
        """
        from apps.nexus_orders.models import Order, OrderStatus
        from apps.nexus_wms.models import PickTask

        # Fetch unassigned orders
        orders = Order.objects.filter(
            tenant=tenant,
            status=OrderStatus.CONFIRMED,
            parent_order__isnull=True,  # exclude sub-orders
            carrier_id__isnull=False,  # carrier assigned
            is_deleted=False,
        ).select_related('warehouse').order_by('-priority', 'created_at')

        if not orders.exists():
            logger.info('WavePlanner: no unassigned orders for tenant %s', tenant.id)
            return 0

        # Group by warehouse + priority
        warehouse_groups = {}
        for order in orders:
            wh_id = order.warehouse_id or 'DEFAULT'
            key = (wh_id, order.priority or 'NORMAL')
            if key not in warehouse_groups:
                warehouse_groups[key] = []
            warehouse_groups[key].append(order)

        total_assigned = 0
        for (wh_id, priority), group_orders in warehouse_groups.items():
            assigned = cls._create_waves_for_group(tenant, wh_id, group_orders)
            total_assigned += assigned

        logger.info(
            'WavePlanner: assigned %d tasks to %d waves for tenant %s',
            total_assigned, total_assigned // cls.ORDERS_PER_WAVE + 1, tenant.id,
        )
        return total_assigned

    @classmethod
    def _create_waves_for_group(cls, tenant, warehouse_id: str, orders: list) -> int:
        """
        Create waves and assign orders to waves in batches of ORDERS_PER_WAVE.
        Each wave gets a UUID and is linked to PickTasks.
        """
        import uuid
        from apps.nexus_wms.models import PickTask

        total_assigned = 0
        for i in range(0, len(orders), cls.ORDERS_PER_WAVE):
            wave_batch = orders[i:i + cls.ORDERS_PER_WAVE]
            wave_id = uuid.uuid4()

            order_ids = [o.id for o in wave_batch]
            pick_tasks = PickTask.objects.filter(
                tenant=tenant,
                order_id__in=order_ids,
                wave_id__isnull=True,
            )
            count = pick_tasks.update(
                wave_id=wave_id,
                task_type='BATCH',  # wave-assigned tasks are batch picks
                updated_at=timezone.now(),
            )
            total_assigned += count
            logger.debug(
                'WavePlanner: created wave %s for %d orders in warehouse %s',
                wave_id, len(wave_batch), warehouse_id,
            )

        return total_assigned
