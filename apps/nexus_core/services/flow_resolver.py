"""
FlowResolver: determines which FlowDefinition applies to a given order.

Resolution priority:
  1. PRODUCT-specific assignment
  2. CATEGORY assignment
  3. CHANNEL assignment
  4. DEFAULT (is_default=True flow)
  5. None → falls back to system VALID_TRANSITIONS
"""

import logging
from django.core.cache import cache

logger = logging.getLogger(__name__)


class FlowResolver:
    CACHE_TTL = 300  # 5 minutes

    @classmethod
    def resolve_for_order(cls, order, tenant):
        """
        Given an order (or order-like object with channel/product/category),
        return the FlowDefinition that should apply, or None for system default.
        """
        from apps.nexus_core.models import FlowAssignment

        # Try cache
        cache_key = f'flow_assignments:{tenant.id}'
        assignments = cache.get(cache_key)

        if assignments is None:
            assignments = list(
                FlowAssignment.objects.filter(
                    tenant=tenant,
                    flow__is_active=True,
                ).select_related('flow').order_by('priority')
            )
            cache.set(cache_key, assignments, cls.CACHE_TTL)

        # Priority 1: PRODUCT-specific
        if hasattr(order, 'primary_product_id') and order.primary_product_id:
            for a in assignments:
                if a.scope == 'PRODUCT' and str(a.product_id) == str(order.primary_product_id):
                    return a.flow

        # Priority 2: CATEGORY
        if hasattr(order, 'primary_category_id') and order.primary_category_id:
            for a in assignments:
                if a.scope == 'CATEGORY' and str(a.category_id) == str(order.primary_category_id):
                    return a.flow

        # Priority 3: CHANNEL
        if hasattr(order, 'channel') and order.channel:
            for a in assignments:
                if a.scope == 'CHANNEL' and a.channel == order.channel:
                    return a.flow

        # Priority 4: DEFAULT
        for a in assignments:
            if a.scope == 'DEFAULT':
                return a.flow

        return None

    @classmethod
    def get_valid_transitions(cls, order, tenant, user=None):
        """
        Returns list of transitions available for current order state and user role.
        """
        flow = cls.resolve_for_order(order, tenant)

        if flow is None:
            # Fall back to system flow
            from apps.nexus_orders.models import VALID_TRANSITIONS
            system_transitions = VALID_TRANSITIONS.get(order.status, [])
            return [
                {
                    'to_status': t,
                    'to_label': t.replace('_', ' ').title(),
                    'label': f'Transition to {t.replace("_", " ").title()}',
                    'requires_note': False,
                    'requires_reason': t == 'CANCELLED',
                    'role_required': '',
                    'trigger_event': f'order.{t.lower()}',
                }
                for t in system_transitions
            ]

        # Custom flow
        current_status = flow.statuses.filter(code=order.flow_status_code).first()
        if not current_status:
            logger.warning(
                'Order %s has flow %s but invalid status %s',
                order.id, flow.id, order.flow_status_code
            )
            return []

        transitions = current_status.outgoing_transitions.select_related('to_status').all()

        result = []
        for t in transitions:
            # Role filtering
            if t.role_required and user:
                from apps.nexus_core.permissions import ROLE_HIERARCHY
                if ROLE_HIERARCHY.get(user.role, 0) < ROLE_HIERARCHY.get(t.role_required, 0):
                    continue  # Skip — user lacks role

            result.append({
                'to_status': t.to_status.code,
                'to_label': t.to_status.label,
                'label': t.label,
                'requires_note': t.requires_note,
                'requires_reason': t.requires_reason,
                'reason_choices': t.reason_choices,
                'role_required': t.role_required,
                'trigger_event': t.trigger_workflow_event,
                'sla_hours': t.to_status.sla_hours,
                'color': t.to_status.color,
            })

        return result

    @classmethod
    def invalidate_cache(cls, tenant_id):
        cache.delete(f'flow_assignments:{tenant_id}')
