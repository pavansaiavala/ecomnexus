import hashlib
import hmac
import ipaddress
import json
import logging
import socket
import time

import requests
from celery import shared_task
from django.utils import timezone


def _is_safe_url(url: str) -> bool:
    try:
        from urllib.parse import urlparse
        hostname = urlparse(url).hostname
        if not hostname:
            return False
        ip = socket.gethostbyname(hostname)
        addr = ipaddress.ip_address(ip)
        return not (addr.is_private or addr.is_loopback or addr.is_link_local)
    except Exception:
        return False

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def create_audit_log_async(self, tenant_id, user_id, action, model_name,
                           object_id, before_json=None, after_json=None,
                           ip_address=None):
    """Async audit log creation — called from signals."""
    try:
        from apps.nexus_core.models import AuditLog, Tenant, User
        tenant = Tenant.objects.get(id=tenant_id)
        user = User.objects.filter(id=user_id).first()
        AuditLog.objects.create(
            tenant=tenant, user=user, action=action,
            model_name=model_name, object_id=str(object_id),
            before_json=before_json, after_json=after_json,
            ip_address=ip_address,
        )
    except Exception as exc:
        raise self.retry(exc=exc, countdown=60)


# ─────────────────────────────────────────────────────────────────
# PHASE 2: Workflow Automation Engine Tasks
# ─────────────────────────────────────────────────────────────────


@shared_task(bind=True, max_retries=3)
def consume_event_bus(self, tenant_id: str):
    """
    Reads pending messages from the tenant's Redis Stream and evaluates
    all matching active WorkflowRules. Called by Celery Beat every 10 seconds.
    """
    try:
        from apps.nexus_core.models import Tenant, WorkflowExecution, WorkflowRule
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.services.event_bus import EventBus
        from apps.nexus_core.services.condition_evaluator import ConditionEvaluator
        from apps.nexus_core.services.action_dispatcher import ActionDispatcher

        try:
            tenant = Tenant.objects.get(id=tenant_id, is_active=True)
        except Tenant.DoesNotExist:
            logger.warning('consume_event_bus: tenant %s not found', tenant_id)
            return

        set_current_tenant(tenant)

        EventBus.ensure_consumer_group(tenant_id)

        messages = EventBus.read_pending(
            tenant_id=tenant_id,
            worker_id=f'celery_{self.request.id or "unknown"}',
        )

        if not messages:
            return

        active_rules = list(
            WorkflowRule.objects.filter(
                tenant=tenant,
                is_active=True,
            ).order_by('priority')
        )

        # Per-tenant daily execution quota — fail-fast ONCE per consumer
        # run. If we're already over quota, don't even evaluate this
        # batch's rules — ack and exit. Cheaper than a per-rule check.
        try:
            from apps.nexus_core.services.workflow_quota import (
                check_quota, QuotaExceeded,
            )
            check_quota(tenant)
            quota_exceeded_reason = ''
        except QuotaExceeded as quota_err:
            quota_exceeded_reason = f'QUOTA: {quota_err.reason}'
            logger.warning(
                'consume_event_bus: tenant %s quota exceeded — skipping %d messages (%s)',
                tenant_id, len(messages), quota_err.detail,
            )
        except Exception:
            # Fail-open on unexpected quota errors — don't drop events.
            logger.exception('Quota check failed for tenant %s — fail-open', tenant_id)
            quota_exceeded_reason = ''

        for msg in messages:
            event_type = msg['event_type']
            entity_type = msg['entity_type']
            entity_id = msg['entity_id']
            payload = msg['payload']

            payload['event_type'] = event_type
            payload['entity_type'] = entity_type
            payload['entity_id'] = entity_id

            matching_rules = [r for r in active_rules if r.trigger_event == event_type]

            # Causation-chain depth — each workflow-emitted event should
            # carry `causation_depth` in its payload so downstream
            # executions see a growing value. Root events have depth=0.
            causation_depth = int(payload.get('causation_depth') or 0)

            for rule in matching_rules:
                start_ms = int(time.time() * 1000)
                conditions_passed = False
                skip_reason = ''
                results = []
                had_failures = False
                guard_tripped = False

                try:
                    # 1) Quota gate — BEFORE the guard. If the tenant is
                    # over budget, record a skipped execution and move on
                    # (no action dispatch, no counter increments).
                    if quota_exceeded_reason:
                        skip_reason = quota_exceeded_reason
                        guard_tripped = True  # reuse flow-control flag

                    # 2) Loop + runaway guard — BEFORE condition eval so
                    # we don't burn cycles on a tripped flow.
                    if not guard_tripped:
                        try:
                            from apps.nexus_core.services.workflow_guard import (
                                check_before_execute, WorkflowGuardTripped,
                            )
                            check_before_execute(
                                tenant_id=str(tenant.pk),
                                rule_id=str(rule.pk),
                                entity_type=entity_type,
                                entity_id=str(entity_id or ''),
                                causation_depth=causation_depth,
                            )
                        except Exception as guard_err:
                            # Treat any guard trip as a skip.
                            reason_str = getattr(guard_err, 'reason', str(guard_err)[:100])
                            skip_reason = f'GUARD: {reason_str}'
                            guard_tripped = True
                            logger.warning(
                                'Workflow guard tripped: rule=%s entity=%s:%s reason=%s',
                                rule.pk, entity_type, entity_id, reason_str,
                            )

                    if not guard_tripped:
                        try:
                            conditions_passed = ConditionEvaluator.evaluate(
                                conditions=rule.conditions,
                                condition_logic=rule.condition_logic,
                                payload=payload,
                            )

                            if conditions_passed:
                                results = ActionDispatcher.dispatch(
                                    entity_type=entity_type,
                                    entity_id=entity_id,
                                    entity=None,  # Would need to fetch entity in real impl
                                    actions=rule.actions,
                                    tenant=tenant,
                                    event_payload=payload,
                                )
                                had_failures = any(r['status'] == 'FAILED' for r in results)

                                rule.execution_count += 1
                                rule.last_triggered_at = timezone.now()
                                rule.save(update_fields=['execution_count', 'last_triggered_at'])
                            else:
                                skip_reason = 'Conditions not met'

                        except Exception as exc:
                            logger.exception(
                                'Error evaluating rule %s for event %s:%s',
                                rule.id, event_type, entity_id,
                            )
                            skip_reason = f'Exception: {str(exc)[:200]}'

                finally:
                    duration_ms = int(time.time() * 1000) - start_ms
                    WorkflowExecution.objects.create(
                        tenant=tenant,
                        rule=rule,
                        trigger_event=event_type,
                        entity_type=entity_type,
                        entity_id=str(entity_id),
                        conditions_passed=conditions_passed,
                        actions_executed=results,
                        total_duration_ms=duration_ms,
                        had_failures=had_failures,
                        event_payload_snapshot=payload,
                        skip_reason=skip_reason,
                    )

                    # Circuit breaker: auto-disable rule after 10 consecutive failures
                    try:
                        from django.core.cache import cache
                        fail_key = f'workflow:rule:fail:{rule.id}'
                        if had_failures:
                            fail_count = cache.incr(fail_key, 1)
                            cache.expire(fail_key, 86400)
                            if fail_count >= 10:
                                rule.is_active = False
                                rule.save(update_fields=['is_active'])
                                logger.warning(
                                    'Circuit breaker: WorkflowRule %s disabled after %d consecutive failures',
                                    rule.id, fail_count,
                                )
                        else:
                            cache.delete(fail_key)
                    except Exception:
                        pass  # Circuit breaker failure must never block event processing

            EventBus.ack(msg['stream_key'], msg['msg_id'])

        logger.debug(
            'consume_event_bus: tenant=%s processed %d messages',
            tenant_id, len(messages),
        )

    except Exception as exc:
        logger.exception('consume_event_bus error for tenant %s', tenant_id)
        raise self.retry(exc=exc, countdown=30)


@shared_task
def fan_out_event_bus_consumers():
    """
    Celery Beat task — runs every 10 seconds.
    Fans out consume_event_bus to each active tenant.
    """
    from apps.nexus_core.models import Tenant
    tenants = Tenant.objects.filter(is_active=True)
    count = 0
    for tenant in tenants:
        consume_event_bus.delay(str(tenant.id))
        count += 1
    logger.debug('fan_out_event_bus_consumers: dispatched to %d tenants', count)
    return count


@shared_task(bind=True, max_retries=5)
def dispatch_webhook_delivery(self, webhook_endpoint_id: str, event_payload: dict):
    """
    Deliver an event payload to a WebhookEndpoint.
    Retry policy: exponential backoff — 5s, 25s, 125s, 625s, 3125s
    """
    try:
        from apps.nexus_core.models import WebhookEndpoint, WebhookDeliveryLog
        from apps.nexus_core.managers import set_current_tenant

        try:
            endpoint = WebhookEndpoint.objects.all_tenants().get(id=webhook_endpoint_id)
        except WebhookEndpoint.DoesNotExist:
            logger.warning('dispatch_webhook_delivery: endpoint %s not found', webhook_endpoint_id)
            return

        set_current_tenant(endpoint.tenant)

        event_type = event_payload.get('event_type', 'unknown')
        payload_bytes = json.dumps(event_payload, default=str).encode('utf-8')
        payload_hash = hashlib.sha256(payload_bytes).hexdigest()
        attempt_number = self.request.retries + 1

        start_ms = int(time.time() * 1000)
        http_status = None
        response_body = ''
        success = False
        error_message = ''

        try:
            if not _is_safe_url(endpoint.url):
                endpoint.record_failure('SSRF: target URL resolves to private/loopback IP')
                return

            signature = ''
            if endpoint.secret_hash:
                sig_bytes = hmac.new(
                    endpoint.secret_hash.encode(),
                    payload_bytes,
                    hashlib.sha256,
                ).hexdigest()
                signature = f'sha256={sig_bytes}'

            response = requests.post(
                endpoint.url,
                data=payload_bytes,
                headers={
                    'Content-Type': 'application/json',
                    'X-Nexus-Event': event_type,
                    'X-Nexus-Signature': signature,
                    'X-Nexus-Delivery-ID': str(self.request.id or ''),
                },
                timeout=10,
            )
            http_status = response.status_code
            response_body = response.text[:500]
            success = 200 <= http_status < 300

            if success:
                endpoint.record_success()
            else:
                endpoint.record_failure(f'HTTP {http_status}: {response_body[:100]}')

        except requests.Timeout:
            error_message = 'Request timed out (10s)'
            endpoint.record_failure(error_message)
        except requests.ConnectionError as e:
            error_message = f'Connection error: {str(e)[:100]}'
            endpoint.record_failure(error_message)
        except Exception as e:
            error_message = str(e)[:200]
            endpoint.record_failure(error_message)

        latency_ms = int(time.time() * 1000) - start_ms

        WebhookDeliveryLog.objects.create(
            tenant=endpoint.tenant,
            endpoint=endpoint,
            event_type=event_type,
            payload_hash=payload_hash,
            attempt_number=attempt_number,
            http_status_code=http_status,
            response_body=response_body,
            latency_ms=latency_ms,
            success=success,
            error_message=error_message,
        )

    except Exception as exc:
        logger.exception('dispatch_webhook_delivery error')
        countdown = 5 * (5 ** self.request.retries)
        raise self.retry(exc=exc, countdown=countdown)


@shared_task
def version_workflow_rule(rule_id: str, tenant_id: str):
    """
    Create a WorkflowRuleVersion snapshot.
    Called from WorkflowRule post_save signal.
    """
    try:
        from apps.nexus_core.models import WorkflowRule, WorkflowRuleVersion, Tenant
        from apps.nexus_core.managers import set_current_tenant

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
        rule = WorkflowRule.objects.get(id=rule_id, tenant=tenant)

        last_version = WorkflowRuleVersion.objects.filter(
            tenant=tenant, rule=rule,
        ).order_by('-version_number').first()

        next_version = (last_version.version_number + 1) if last_version else 1

        WorkflowRuleVersion.objects.create(
            tenant=tenant,
            rule=rule,
            version_number=next_version,
            rule_snapshot={
                'id': str(rule.id),
                'name': rule.name,
                'trigger_event': rule.trigger_event,
                'conditions': rule.conditions,
                'condition_logic': rule.condition_logic,
                'actions': rule.actions,
                'is_active': rule.is_active,
                'priority': rule.priority,
            },
        )
        logger.debug('WorkflowRule %s: version %d created', rule_id, next_version)
    except Exception:
        logger.exception('version_workflow_rule failed for rule %s', rule_id)


@shared_task
def sweep_old_workflow_versions():
    """
    Celery Beat task — runs weekly.
    Deletes WorkflowRuleVersion records older than 90 days.
    """
    from django.utils import timezone
    from datetime import timedelta
    from apps.nexus_core.models import WorkflowRuleVersion

    cutoff = timezone.now() - timedelta(days=90)
    deleted, _ = WorkflowRuleVersion.objects.all_tenants().filter(
        created_at__lt=cutoff,
    ).delete()
    logger.info('sweep_old_workflow_versions: deleted %d records', deleted)
    return deleted


# ─────────────────────────────────────────────────────────────────
# PHASE 3: Audit Logs & Traceability
# ─────────────────────────────────────────────────────────────────


@shared_task(bind=True, max_retries=3)
def write_audit_log_async(
    self,
    tenant_id: str,
    action: str,
    model_name: str,
    object_id: str = '',
    user_id: str = None,
    log_type: str = 'data',
    resource_type: str = '',
    resource_label: str = '',
    before_json: dict = None,
    after_json: dict = None,
    ip_address: str = None,
    error_message: str = '',
):
    """
    Full async audit log write with all Phase 3 fields.
    Called by AuditService.log_async() and directly by Celery tasks.
    """
    try:
        from apps.nexus_core.models import AuditLog, Tenant, User
        from apps.nexus_core.managers import set_current_tenant

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        user = None
        actor_name = ''
        actor_role = ''
        if user_id:
            user = User.objects.filter(id=user_id).first()
            if user:
                actor_name = user.full_name or user.email
                actor_role = getattr(user, 'role', '')

        AuditLog.objects.create(
            tenant=tenant,
            user=user,
            action=action,
            log_type=log_type,
            model_name=model_name,
            object_id=str(object_id),
            resource_type=resource_type or model_name,
            resource_label=resource_label,
            actor_name=actor_name,
            actor_role=actor_role,
            before_json=before_json,
            after_json=after_json,
            ip_address=ip_address or None,
            error_message=error_message or '',
        )
    except Exception as exc:
        logger.exception('write_audit_log_async failed: action=%s tenant=%s', action, tenant_id)
        raise self.retry(exc=exc, countdown=60)


@shared_task
def sweep_audit_logs():
    """
    Celery Beat — runs weekly Sunday 03:00 UTC.
    Deletes AuditLog rows older than tenant-configured retention_days.
    Default: 365 days. Min enforced: 90 days.

    Deletion is done in chunks of 5,000 rows to avoid long-running
    transactions that could lock the table.
    """
    from apps.nexus_core.models import AuditLog, Tenant, TenantSettings
    from django.utils import timezone
    from datetime import timedelta

    total_deleted = 0
    for tenant in Tenant.objects.filter(is_active=True):
        try:
            retention_days = int(
                TenantSettings.get(tenant, 'audit_log_retention_days', 365)
            )
            retention_days = max(90, min(retention_days, 3650))  # clamp 90–3650
            cutoff = timezone.now() - timedelta(days=retention_days)

            # Chunked deletion — 5,000 rows at a time
            while True:
                ids = list(
                    AuditLog.objects.filter(
                        tenant=tenant,
                        created_at__lt=cutoff,
                    ).values_list('id', flat=True)[:5000]
                )
                if not ids:
                    break
                deleted_count, _ = AuditLog.objects.filter(id__in=ids).delete()
                total_deleted += deleted_count
                if deleted_count < 5000:
                    break

        except Exception:
            logger.exception(
                'sweep_audit_logs: error for tenant %s', tenant.schema_name
            )

    logger.info('sweep_audit_logs: deleted %d records total', total_deleted)
    return total_deleted
