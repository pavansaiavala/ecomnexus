from celery import shared_task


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
