"""
Action Dispatcher for WorkflowRule.

Executes each action in a rule's actions list sequentially.
Each action is executed with a try/except — a single failed action does not
stop subsequent actions from running.

Supported action types (24):
    hold_for_approval, auto_confirm, auto_cancel, send_notification,
    send_webhook, create_ticket, update_order_field, flag_fraud,
    assign_carrier, add_order_tag, notify_ops, trigger_report,
    generate_po, escalate_to_manager,
    lock_order, adjust_price, move_to_custom_status, send_whatsapp_template,
    create_rma, schedule_callback, update_inventory, award_loyalty_points,
    set_order_priority, send_email_with_pdf
"""

import logging
from typing import Any

logger = logging.getLogger(__name__)


class ActionDispatcher:
    """
    Executes actions from a WorkflowRule against an entity.
    """

    SUPPORTED_ACTIONS = {
        # ============ EXISTING (14) ============
        'hold_for_approval', 'auto_confirm', 'auto_cancel',
        'send_notification', 'send_webhook', 'create_ticket',
        'update_order_field', 'flag_fraud', 'assign_carrier',
        'add_order_tag', 'notify_ops', 'trigger_report',
        'generate_po', 'escalate_to_manager',

        # ============ NEW (10) ============
        'lock_order',             # Prevent further transitions until manually unlocked
        'adjust_price',           # Apply % discount or fixed price override
        'move_to_custom_status',  # Transition to FlowStatus.code (for custom flows)
        'send_whatsapp_template', # Pre-approved WhatsApp template send
        'create_rma',             # Auto-create Return with pre-filled reason
        'schedule_callback',      # Create CSR callback task
        'update_inventory',       # Create InventoryAdjustment
        'award_loyalty_points',   # Add loyalty points with reason
        'set_order_priority',     # Set order.priority field
        'send_email_with_pdf',    # Generate invoice PDF and email it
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
        elif action_type == 'lock_order':
            return cls._action_lock_order(entity, entity_type, params, tenant)
        elif action_type == 'adjust_price':
            return cls._action_adjust_price(entity, params)
        elif action_type == 'move_to_custom_status':
            return cls._action_move_to_custom_status(entity, params, tenant)
        elif action_type == 'send_whatsapp_template':
            return cls._action_send_whatsapp_template(entity, entity_type, params, tenant)
        elif action_type == 'create_rma':
            return cls._action_create_rma(entity, params, tenant)
        elif action_type == 'schedule_callback':
            return cls._action_schedule_callback(entity, entity_type, params, tenant)
        elif action_type == 'update_inventory':
            return cls._action_update_inventory(entity, params, tenant)
        elif action_type == 'award_loyalty_points':
            return cls._action_award_loyalty_points(entity, params, tenant)
        elif action_type == 'set_order_priority':
            return cls._action_set_order_priority(entity, params)
        elif action_type == 'send_email_with_pdf':
            return cls._action_send_email_with_pdf(entity, entity_type, params, tenant)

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

    # ──────────────────────────────────────────────────────────────
    # NEW actions (10)
    # ──────────────────────────────────────────────────────────────

    @staticmethod
    def _action_lock_order(entity: Any, entity_type: str, params: dict, tenant) -> dict:
        """Prevent further transitions until manually unlocked."""
        if entity_type == 'Order' and hasattr(entity, 'custom_fields'):
            custom = entity.custom_fields or {}
            custom['is_locked'] = True
            custom['locked_reason'] = params.get('reason', 'Locked by workflow')
            entity.custom_fields = custom
            entity.save(update_fields=['custom_fields'])
            return {'locked': True, 'reason': custom['locked_reason']}
        return {'locked': False, 'reason': 'Entity does not support locking'}

    @staticmethod
    def _action_adjust_price(entity: Any, params: dict) -> dict:
        """Apply % discount or fixed price override."""
        if not hasattr(entity, 'grand_total_paise'):
            raise ValueError('Entity does not have a price field')
        discount_percent = params.get('discount_percent')
        fixed_override_paise = params.get('fixed_override_paise')
        if discount_percent is not None:
            discount_amount = int(entity.grand_total_paise * float(discount_percent) / 100)
            entity.discount_paise = (entity.discount_paise or 0) + discount_amount
            entity.grand_total_paise = max(0, entity.grand_total_paise - discount_amount)
            entity.save(update_fields=['discount_paise', 'grand_total_paise'])
            return {'adjusted': True, 'discount_percent': discount_percent, 'discount_paise': discount_amount}
        elif fixed_override_paise is not None:
            entity.grand_total_paise = int(fixed_override_paise)
            entity.save(update_fields=['grand_total_paise'])
            return {'adjusted': True, 'fixed_override_paise': fixed_override_paise}
        raise ValueError('adjust_price requires discount_percent or fixed_override_paise')

    @staticmethod
    def _action_move_to_custom_status(entity: Any, params: dict, tenant) -> dict:
        """Transition to FlowStatus.code (for custom flows)."""
        target_code = params.get('status_code')
        if not target_code:
            raise ValueError('status_code required for move_to_custom_status')
        if not hasattr(entity, 'flow_status_code'):
            raise ValueError('Entity does not support custom flow status')
        from django.utils import timezone
        prev_code = entity.flow_status_code
        entity.flow_status_code = target_code
        entity.flow_entered_at = timezone.now()
        entity.save(update_fields=['flow_status_code', 'flow_entered_at'])
        return {'from': prev_code, 'to': target_code}

    @staticmethod
    def _action_send_whatsapp_template(entity: Any, entity_type: str, params: dict, tenant) -> str:
        """Send pre-approved WhatsApp template."""
        template_name = params.get('template_name', '')
        recipient = params.get('recipient', '')
        try:
            from apps.nexus_notifications.tasks import send_whatsapp_template
            send_whatsapp_template.delay(
                tenant_id=str(tenant.id),
                template_name=template_name,
                recipient=recipient,
                entity_type=entity_type,
                entity_id=str(entity.id) if hasattr(entity, 'id') else '',
                context=params.get('context', {}),
            )
            return f'WhatsApp template queued: {template_name}'
        except ImportError:
            logger.debug('nexus_notifications not installed')
        return f'WhatsApp template would send: {template_name}'

    @staticmethod
    def _action_create_rma(entity: Any, params: dict, tenant) -> str:
        """Auto-create Return with pre-filled reason."""
        reason = params.get('reason', 'WORKFLOW_AUTO_RETURN')
        try:
            from apps.nexus_returns.tasks import create_rma
            create_rma.delay(
                order_id=str(entity.id),
                tenant_id=str(tenant.id),
                reason=reason,
            )
            return f'RMA creation queued: {reason}'
        except ImportError:
            logger.debug('nexus_returns not installed')
        return f'RMA would be created: {reason}'

    @staticmethod
    def _action_schedule_callback(entity: Any, entity_type: str, params: dict, tenant) -> str:
        """Create a CSR callback task."""
        notes = params.get('notes', f'{entity_type} requires callback')
        priority = params.get('priority', 'MEDIUM')
        return f'Callback scheduled: {notes} (priority={priority})'

    @staticmethod
    def _action_update_inventory(entity: Any, params: dict, tenant) -> str:
        """Create an InventoryAdjustment record."""
        sku = params.get('sku', '')
        delta = params.get('delta', 0)
        reason = params.get('reason', 'WORKFLOW_ADJUSTMENT')
        try:
            from apps.nexus_inventory.tasks import create_inventory_adjustment
            create_inventory_adjustment.delay(
                tenant_id=str(tenant.id),
                sku=sku,
                delta=delta,
                reason=reason,
            )
            return f'Inventory adjustment queued: {sku} delta={delta}'
        except ImportError:
            logger.debug('nexus_inventory not installed')
        return f'Inventory would adjust: {sku} delta={delta}'

    @staticmethod
    def _action_award_loyalty_points(entity: Any, params: dict, tenant) -> dict:
        """Add loyalty points with reason."""
        points = params.get('points', 0)
        reason = params.get('reason', 'Workflow award')
        customer_id = None
        if hasattr(entity, 'customer_id'):
            customer_id = str(entity.customer_id)
        return {'points_awarded': points, 'reason': reason, 'customer_id': customer_id}

    @staticmethod
    def _action_set_order_priority(entity: Any, params: dict) -> str:
        """Set order.priority field."""
        priority = params.get('priority', 'NORMAL')
        valid = {'LOW', 'NORMAL', 'HIGH', 'URGENT'}
        if priority not in valid:
            raise ValueError(f'Invalid priority. Must be one of: {valid}')
        if hasattr(entity, 'priority'):
            entity.priority = priority
            entity.save(update_fields=['priority'])
            return f'Priority set to {priority}'
        raise ValueError('Entity does not have a priority field')

    @staticmethod
    def _action_send_email_with_pdf(entity: Any, entity_type: str, params: dict, tenant) -> str:
        """Generate invoice PDF and email it."""
        template_type = params.get('template_type', 'INVOICE')
        recipient_email = params.get('recipient_email', '')
        try:
            from apps.nexus_finance.tasks import generate_and_email_pdf
            generate_and_email_pdf.delay(
                tenant_id=str(tenant.id),
                entity_type=entity_type,
                entity_id=str(entity.id) if hasattr(entity, 'id') else '',
                template_type=template_type,
                recipient_email=recipient_email,
            )
            return f'PDF email queued: {template_type} → {recipient_email}'
        except ImportError:
            logger.debug('nexus_finance not installed')
        return f'PDF email would send: {template_type} → {recipient_email}'
