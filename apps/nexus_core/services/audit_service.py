"""
AuditService — single interface for all audit log writes.

All new code in Phase 3+ should call AuditService.log() instead of
calling AuditLog.objects.create() directly. Existing direct calls
remain but are progressively migrated.

The service:
1. Enriches the log entry with actor snapshot fields
2. Chooses sync vs async write based on caller context
3. Never raises exceptions — audit failure must never break the caller
4. Is fully stateless (all @classmethod or @staticmethod)
"""

import logging

logger = logging.getLogger(__name__)


class AuditService:

    # Maps action codes → log_type for automatic classification
    ACTION_LOG_TYPE_MAP = {
        'LOGIN': 'auth',
        'LOGOUT': 'auth',
        'LOGIN_FAILED': 'auth',
        'ACCOUNT_LOCKED': 'security',
        'INVITE_CREATED': 'auth',
        'INVITE_ACCEPTED': 'auth',
        'MFA_ENROLLED': 'auth',
        'MFA_DISABLED': 'auth',
        'PASSWORD_CHANGED': 'auth',
        'SESSION_REVOKED': 'auth',
        'PERMISSION_GRANTED': 'access',
        'PERMISSION_REVOKED': 'access',
        'ROLE_CHANGE': 'access',
        'API_KEY_CREATE': 'access',
        'API_KEY_REVOKE': 'access',
        'PLUGIN_ACTIVATE': 'system',
        'PLUGIN_DEACTIVATE': 'system',
        'SETTINGS_CHANGE': 'system',
        'WORKFLOW_RULE_CREATED': 'workflow',
        'WORKFLOW_RULE_UPDATED': 'workflow',
        'WORKFLOW_RULE_DELETED': 'workflow',
        'WEBHOOK_CREATED': 'system',
        'WEBHOOK_DELETED': 'system',
        'EXPORT_CREATED': 'data',
        'SECURITY_AI_QUERIED': 'security',
        'CREATE': 'data',
        'UPDATE': 'data',
        'DELETE': 'data',
        'SOFT_DELETE': 'data',
    }

    @classmethod
    def log(
        cls,
        tenant,
        action: str,
        model_name: str,
        object_id: str = '',
        user=None,
        log_type: str = '',
        resource_type: str = '',
        resource_label: str = '',
        before_json: dict = None,
        after_json: dict = None,
        ip_address: str = None,
        user_agent: str = '',
        error_message: str = '',
    ):
        """
        Write an audit log entry synchronously.
        Safe to call from views. Never raises exceptions.
        """
        try:
            from apps.nexus_core.models import AuditLog

            resolved_log_type = log_type or cls.ACTION_LOG_TYPE_MAP.get(action, 'data')
            actor_name = ''
            actor_role = ''
            if user and hasattr(user, 'full_name'):
                actor_name = user.full_name or user.email
                actor_role = getattr(user, 'role', '')

            AuditLog.objects.create(
                tenant=tenant,
                user=user,
                action=action,
                log_type=resolved_log_type,
                model_name=model_name,
                object_id=str(object_id),
                resource_type=resource_type or model_name,
                resource_label=resource_label,
                actor_name=actor_name,
                actor_role=actor_role,
                before_json=before_json,
                after_json=after_json,
                ip_address=ip_address or None,
                user_agent=user_agent[:500] if user_agent else '',
                error_message=error_message,
            )
        except Exception:
            logger.exception(
                'AuditService.log failed: action=%s model=%s object=%s',
                action, model_name, object_id,
            )

    @classmethod
    def log_async(
        cls,
        tenant_id: str,
        action: str,
        model_name: str,
        object_id: str = '',
        user_id: str = None,
        log_type: str = '',
        resource_type: str = '',
        resource_label: str = '',
        before_json: dict = None,
        after_json: dict = None,
        ip_address: str = None,
        error_message: str = '',
    ):
        """
        Queue an audit log write as a Celery task.
        Safe to call from any Celery task. Never raises exceptions.
        """
        try:
            from apps.nexus_core.tasks import write_audit_log_async

            write_audit_log_async.delay(
                tenant_id=tenant_id,
                user_id=user_id,
                action=action,
                log_type=log_type or cls.ACTION_LOG_TYPE_MAP.get(action, 'data'),
                model_name=model_name,
                object_id=str(object_id),
                resource_type=resource_type or model_name,
                resource_label=resource_label,
                before_json=before_json,
                after_json=after_json,
                ip_address=ip_address,
                error_message=error_message,
            )
        except Exception:
            logger.exception(
                'AuditService.log_async failed: action=%s tenant=%s',
                action, tenant_id,
            )

    @staticmethod
    def get_ip(request) -> str:
        """Extract client IP from request."""
        xff = request.META.get('HTTP_X_FORWARDED_FOR', '')
        if xff:
            return xff.split(',')[0].strip()
        return request.META.get('REMOTE_ADDR', '') or ''
