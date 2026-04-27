import fnmatch

from rest_framework.permissions import BasePermission

# Canonical role hierarchy — matches frontend src/utils/rbac.ts exactly.
# Single source of truth: any change here must be mirrored in the frontend.
ROLE_HIERARCHY = {
    'OWNER': 9,
    'SUPER_ADMIN': 8,
    'OPS_MANAGER': 7,
    'WAREHOUSE_OPERATOR': 6,
    'CSR': 5,
    'FINANCE_MANAGER': 4,
    'MARKETING': 3,
    'IT_ADMIN': 2,
    'READ_ONLY': 1,
    'VENDOR': 2,  # Same level as IT_ADMIN; scoped via IsVendorUser
}


class IsNexusAuthenticated(BasePermission):
    """Validates JWT and ensures user belongs to request tenant."""

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.nexus_tenant and request.user.tenant_id:
            return str(request.user.tenant_id) == str(request.nexus_tenant.id)
        return True


class IsOwnerOrSuperAdmin(IsNexusAuthenticated):
    """role in [OWNER, SUPER_ADMIN]"""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return request.user.role in ('OWNER', 'SUPER_ADMIN')


class IsSuperAdmin(IsNexusAuthenticated):
    """role in [OWNER, SUPER_ADMIN]"""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return request.user.role in ('OWNER', 'SUPER_ADMIN')


class IsOpsManagerOrAbove(IsNexusAuthenticated):
    """level >= 7: OWNER, SUPER_ADMIN, OPS_MANAGER"""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return ROLE_HIERARCHY.get(request.user.role, 0) >= 7


class IsWarehouseOperatorOrAbove(IsNexusAuthenticated):
    """level >= 6: WAREHOUSE_OPERATOR, OPS_MANAGER, SUPER_ADMIN, OWNER"""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return ROLE_HIERARCHY.get(request.user.role, 0) >= 6


class IsCSROrAbove(IsNexusAuthenticated):
    """level >= 5: CSR, WAREHOUSE_OPERATOR, OPS_MANAGER, SUPER_ADMIN, OWNER"""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return ROLE_HIERARCHY.get(request.user.role, 0) >= 5


class IsFinanceOrAbove(IsNexusAuthenticated):
    """OWNER, SUPER_ADMIN, OPS_MANAGER, FINANCE_MANAGER — finance access roles."""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return request.user.role in ('OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'FINANCE_MANAGER')


class IsMarketingOrAbove(IsNexusAuthenticated):
    """level >= 3: MARKETING, FINANCE_MANAGER, CSR, WAREHOUSE_OPERATOR, OPS_MANAGER, SUPER_ADMIN, OWNER"""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return ROLE_HIERARCHY.get(request.user.role, 0) >= 3


class IsITAdminOrAbove(IsNexusAuthenticated):
    """IT_ADMIN, OPS_MANAGER, SUPER_ADMIN, OWNER — technical/integration access."""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return request.user.role in ('OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'IT_ADMIN')


class IsSettingsAdmin(IsNexusAuthenticated):
    """user.is_settings_admin = True OR role in [OWNER, SUPER_ADMIN]"""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return (
            request.user.is_settings_admin
            or request.user.role in ('OWNER', 'SUPER_ADMIN')
        )


class IsNexusStaff(BasePermission):
    """user.is_staff = True — Nexus internal team only."""

    def has_permission(self, request, view):
        return (
            request.user
            and request.user.is_authenticated
            and request.user.is_staff
        )


class IsPluginActive(BasePermission):
    """
    Checks PluginConfig.is_active for the given plugin_name.
    Usage: IsPluginActive.for_plugin('WMS')
    Returns 403 if plugin not active for tenant.
    """

    plugin_name = None

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if not request.nexus_tenant:
            return False

        from .models import PluginConfig
        return PluginConfig.objects.filter(
            tenant=request.nexus_tenant,
            plugin_name=self.plugin_name,
            is_active=True,
            is_deleted=False,
        ).exists()

    @classmethod
    def for_plugin(cls, plugin_name):
        """Returns a permission class specific to that plugin."""
        return type(
            f'IsPluginActive_{plugin_name}',
            (cls,),
            {'plugin_name': plugin_name},
        )


class IsVendorUser(BasePermission):
    """
    Grants access only to authenticated users with role=VENDOR.
    These users can only access their own vendor's data (vendor_id scoped).
    """
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        return request.user.role == 'VENDOR'


class IsOpsManagerOrVendor(IsNexusAuthenticated):
    """
    Allows both Ops Managers (and above) AND vendor portal users.
    Used for endpoints that vendors should see read-only views of.
    """
    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        role = request.user.role
        return ROLE_HIERARCHY.get(role, 0) >= 7 or role == 'VENDOR'


# ─────────────────────────────────────────────────────────────────
# TENANT SCOPED MIXIN (SEC-020 / FINDING-004)
# ─────────────────────────────────────────────────────────────────


class TenantScopedMixin:
    """
    Mixin that guarantees every queryset is filtered to request.nexus_tenant.

    Apply to ViewSets that don't already have explicit tenant filtering in
    get_queryset(). Fails closed: if nexus_tenant is not set, returns .none().

    Usage:
        class OrderViewSet(TenantScopedMixin, viewsets.ModelViewSet):
            ...
    """

    def get_queryset(self):
        qs = super().get_queryset()
        tenant = getattr(self.request, 'nexus_tenant', None)
        if tenant is None:
            return qs.none()  # Fail closed — never expose cross-tenant data
        return qs.filter(tenant=tenant)


# ─────────────────────────────────────────────────────────────────
# API KEY SCOPE ROLE MATRIX (FINDING-001)
# ─────────────────────────────────────────────────────────────────

SCOPE_ROLE_MATRIX = {
    'OWNER':              ['*'],
    'SUPER_ADMIN':        ['*'],
    'IT_ADMIN':           ['api_keys.*', 'integrations.*', 'webhooks.*'],
    'OPS_MANAGER':        ['orders.*', 'products.*', 'inventory.*', 'customers.*', 'shipments.*'],
    'FINANCE_MANAGER':    ['invoices.*', 'payments.*', 'reports.read', 'reconciliations.*'],
    'MARKETING':          ['campaigns.*', 'customers.read', 'products.read'],
    'CSR':                ['orders.read', 'orders.notes.write', 'customers.read', 'tickets.*'],
    'WAREHOUSE_OPERATOR': ['orders.read', 'shipments.write', 'inventory.adjust'],
    'READ_ONLY':          ['*.read'],
    'VENDOR':             ['vendors.self.*'],
}


def scope_is_allowed_for_role(scope: str, role: str) -> bool:
    """
    Returns True if the given scope is permitted for the given role.

    Wildcard '*' in the matrix means all scopes are allowed.
    Patterns use fnmatch-style matching (e.g. 'orders.*' matches 'orders.read').
    """
    allowed_patterns = SCOPE_ROLE_MATRIX.get(role, [])
    for pattern in allowed_patterns:
        if pattern == '*':
            return True
        if fnmatch.fnmatch(scope, pattern):
            return True
    return False


def validate_scopes_for_role(requested_scopes: list, role: str) -> list:
    """
    Returns list of scopes that are NOT allowed for the given role.
    Empty list means all requested scopes are permitted.
    """
    return [s for s in requested_scopes if not scope_is_allowed_for_role(s, role)]
