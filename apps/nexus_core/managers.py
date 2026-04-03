import threading

from django.db import models

_nexus_local = threading.local()


def get_current_tenant():
    """Read the current tenant from thread-local storage."""
    return getattr(_nexus_local, 'tenant', None)


def set_current_tenant(tenant):
    """Set the current tenant in thread-local storage."""
    _nexus_local.tenant = tenant


def clear_current_tenant():
    """Clear the current tenant from thread-local storage."""
    _nexus_local.tenant = None


class NexusTenantQuerySet(models.QuerySet):
    def delete(self):
        """Soft delete all records in queryset."""
        from django.utils import timezone
        return self.update(is_deleted=True, deleted_at=timezone.now())


class NexusTenantManager(models.Manager):

    def get_queryset(self):
        tenant = get_current_tenant()
        qs = super().get_queryset().filter(is_deleted=False)
        if tenant:
            qs = qs.filter(tenant=tenant)
        return qs

    def deleted(self):
        """Return only soft-deleted records for the current tenant."""
        tenant = get_current_tenant()
        qs = super().get_queryset().filter(is_deleted=True)
        if tenant:
            qs = qs.filter(tenant=tenant)
        return qs

    def all_tenants(self):
        """Bypass tenant scoping — use only in management commands and admin."""
        return super().get_queryset().filter(is_deleted=False)

    def unfiltered(self):
        """All records including deleted — admin use only."""
        return super().get_queryset()
