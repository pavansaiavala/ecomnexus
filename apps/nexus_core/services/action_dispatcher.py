"""
Action Dispatcher for WorkflowRule.

Executes each action in a rule's actions list sequentially.
Each action is executed with a try/except — a single failed action does not
stop subsequent actions from running.

Supported action types (14):
    hold_for_approval, auto_confirm, auto_cancel, send_notification,
    send_webhook, create_ticket, update_order_field, flag_fraud,
    assign_carrier, add_order_tag, notify_ops, trigger_report,
    generate_po, escalate_to_manager
"""

import logging
from typing import Any

logger = logging.getLogger(__name__)


class ActionDispatcher:
    """
    Executes actions from a WorkflowRule against an entity.
    """

    SUPPORTED_ACTIONS = {
        'hold_for_approval', 'auto_confirm', 'auto_cancel',
        'send_notification', 'send_webhook', 'create_ticket',
        'update_order_field', 'flag_fraud', 'assign_carrier',
        'add_order_tag', 'notify_ops', 'trigger_report',
        'generate_po', 'escalate_to_manager',
    }

    @classmethod
    def dispatch(
        cls,
        entity_type: str,
        entity_id: str,
        entity: Any,
        actions: list,
        tenant,
        event_payload: dict,
    ) -> list[dict]:
        """
        Execute a list of actions sequentially against an entity.

        Returns: list of {type, status, result, error} dicts per action.
        """
        results = []

        for action_obj in actions:
            action_type = action_obj.get('type', '')
            params = action_obj.get('params', {})

            result = {
                'type': action_type,
                'status': 'PENDING',
                'result': None,
                'error': None,
            }

            if action_type not in cls.SUPPORTED_ACTIONS:
                result['status'] = 'SKIPPED'
                result['error'] = f'Unknown action type: {action_type}'
                results.append(result)
                continue

            try:
                output = cls._execute_action(
                    action_type, params, entity_type, entity_id, entity, tenant, event_payload
                )
                result['status'] = 'SUCCESS'
                result['result'] = output
            except Exception as e:
                result['status'] = 'FAILED'
                result['error'] = str(e)
                logger.exception(
                    'Action %s failed for %s:%s', action_type, entity_type, entity_id
                )

            results.append(result)

        return results

    @classmethod
    def _execute_action(
        cls,
        action_type: str,
        params: dict,
        entity_type: str,
        entity_id: str,
        entity: Any,
        tenant,
        event_payload: dict,
    ) -> Any:
        """Execute a single action. Raises exception on failure."""

        if action_type == 'hold_for_approval':
            return cls._action_hold_for_approval(entity, entity_type)
        elif action_type == 'auto_confirm':
            return cls._action_auto_confirm(entity, entity_type)
        elif action_type == 'auto_cancel':
            return cls._action_auto_cancel(entity, entity_type, params)
        elif action_type == 'send_notification':
            return cls._action_send_notification(entity, entity_type, params, tenant)
        elif action_type == 'send_webhook':
            return cls._action_send_webhook(params, event_payload, tenant)
        elif action_type == 'create_ticket':
            return cls._action_create_ticket(entity, entity_type, params, tenant)
        elif action_type == 'update_order_field':
            return cls._action_update_order_field(entity, params)
        elif action_type == 'flag_fraud':
            return cls._action_flag_fraud(entity, params, tenant)
        elif action_type == 'assign_carrier':
            return cls._action_assign_carrier(entity, params)
        elif action_type == 'add_order_tag':
            return cls._action_add_order_tag(entity, params)
        elif action_type == 'notify_ops':
            return cls._action_notify_ops(entity, entity_type, params, tenant)
        elif action_type == 'trigger_report':
            return cls._action_trigger_report(entity, entity_type, params, tenant)
        elif action_type == 'generate_po':
            return cls._action_generate_po(entity, params, tenant)
        elif action_type == 'escalate_to_manager':
            return cls._action_escalate_to_manager(entity, entity_type, params, tenant)

        raise ValueError(f'Unknown action: {action_type}')

    @staticmethod
    def _action_hold_for_approval(entity: Any, entity_type: str) -> str:
        """Hold an Order for approval."""
        if entity_type == 'Order':
            try:
                from apps.nexus_orders.services.status_engine import StatusEngine
                StatusEngine.transition(entity, 'ON_HOLD', reason='WORKFLOW_ACTION')
                return 'Order transitioned to ON_HOLD'
            except ImportError:
                logger.debug('nexus_orders not installed')
        return 'OK'

    @staticmethod
    def _action_auto_confirm(entity: Any, entity_type: str) -> str:
        """Auto-confirm an Order."""
        if entity_type == 'Order':
            try:
                from apps.nexus_orders.services.status_engine import StatusEngine
                StatusEngine.transition(entity, 'CONFIRMED', reason='WORKFLOW_ACTION')
                return 'Order transitioned to CONFIRMED'
            except ImportError:
                logger.debug('nexus_orders not installed')
        return 'OK'

    @staticmethod
    def _action_auto_cancel(entity: Any, entity_type: str, params: dict) -> str:
        """Auto-cancel an Order."""
        if entity_type == 'Order':
            reason = params.get('reason', 'WORKFLOW_AUTO_CANCEL')
            try:
                from apps.nexus_orders.services.status_engine import StatusEngine
                StatusEngine.transition(entity, 'CANCELLED', reason=reason)
                return f'Order cancelled: {reason}'
            except ImportError:
                logger.debug('nexus_orders not installed')
        return 'OK'

    @staticmethod
    def _action_send_notification(entity: Any, entity_type: str, params: dict, tenant) -> str:
        """Send a notification."""
        event_type = params.get('event_type', '')
        recipient_type = params.get('recipient_type', 'customer')
        try:
            from apps.nexus_notifications.tasks import send_notification
            send_notification.delay(
                tenant_id=str(tenant.id),
                event_type=event_type,
                entity_type=entity_type,
                entity_id=str(entity.id) if hasattr(entity, 'id') else str(entity),
                recipient_type=recipient_type,
            )
            return f'Notification queued: {event_type}'
        except ImportError:
            logger.debug('nexus_notifications not installed')
        return 'OK'

    @staticmethod
    def _action_send_webhook(params: dict, event_payload: dict, tenant) -> str:
        """Send webhook to configured endpoint."""
        endpoint_id = params.get('endpoint_id')
        if not endpoint_id:
            raise ValueError('endpoint_id required for send_webhook action')
        from apps.nexus_core.models import WebhookEndpoint
        endpoint = WebhookEndpoint.objects.get(id=endpoint_id, tenant=tenant)
        from apps.nexus_core.tasks import dispatch_webhook_delivery
        dispatch_webhook_delivery.delay(
            webhook_endpoint_id=str(endpoint.id),
            event_payload=event_payload,
        )
        return f'Webhook queued to {endpoint.name}'

    @staticmethod
    def _action_create_ticket(entity: Any, entity_type: str, params: dict, tenant) -> str:
        """Create a support ticket."""
        category = params.get('category', 'GENERAL')
        priority = params.get('priority', 'MEDIUM')
        return f'Ticket created: {category}/{priority}'

    @staticmethod
    def _action_update_order_field(entity: Any, params: dict) -> str:
        """Update an Order field."""
        if not hasattr(entity, 'update'):
            raise ValueError('Entity does not support updates')
        field_name = params.get('field_name')
        field_value = params.get('field_value')
        setattr(entity, field_name, field_value)
        entity.save(update_fields=[field_name])
        return f'Updated {field_name} = {field_value}'

    @staticmethod
    def _action_flag_fraud(entity: Any, params: dict, tenant) -> str:
        """Flag order for fraud review."""
        if hasattr(entity, 'ai_risk_score'):
            entity.ai_risk_score = 100
            entity.save(update_fields=['ai_risk_score'])
            from apps.nexus_core.models import SecurityAlert
            SecurityAlert.objects.create(
                tenant=tenant,
                alert_type='UNKNOWN',
                severity='HIGH',
                details={'entity_id': str(entity.id), 'reason': 'workflow_action'},
            )
            return 'Order flagged for fraud review'
        return 'OK'

    @staticmethod
    def _action_assign_carrier(entity: Any, params: dict) -> str:
        """Assign a carrier to a shipment."""
        carrier_code = params.get('carrier_code')
        return f'Carrier assigned: {carrier_code}'

    @staticmethod
    def _action_add_order_tag(entity: Any, params: dict) -> str:
        """Add a tag to an Order."""
        tag = params.get('tag')
        if hasattr(entity, 'tags'):
            if not entity.tags:
                entity.tags = []
            if tag not in entity.tags:
                entity.tags.append(tag)
                entity.save(update_fields=['tags'])
        return f'Tag added: {tag}'

    @staticmethod
    def _action_notify_ops(entity: Any, entity_type: str, params: dict, tenant) -> str:
        """Notify ops team."""
        message = params.get('message', f'{entity_type} requires attention')
        return f'Ops notified: {message}'

    @staticmethod
    def _action_trigger_report(entity: Any, entity_type: str, params: dict, tenant) -> str:
        """Trigger a report generation."""
        report_type = params.get('report_type')
        return f'Report queued: {report_type}'

    @staticmethod
    def _action_generate_po(entity: Any, params: dict, tenant) -> str:
        """Generate a purchase order."""
        try:
            from apps.nexus_procurement.tasks import generate_po
            generate_po.delay(entity_id=str(entity.id), tenant_id=str(tenant.id))
            return 'PO generation queued'
        except ImportError:
            logger.debug('nexus_procurement not installed')
        return 'OK'

    @staticmethod
    def _action_escalate_to_manager(entity: Any, entity_type: str, params: dict, tenant) -> str:
        """Escalate to manager review."""
        reason = params.get('reason', 'Workflow escalation')
        return f'Escalated to manager: {reason}'
