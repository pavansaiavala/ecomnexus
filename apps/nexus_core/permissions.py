from rest_framework.permissions import BasePermission

ROLE_HIERARCHY = {
    'OWNER': 9,
    'SUPER_ADMIN': 8,
    'OPS_MANAGER': 7,
    'FINANCE_MANAGER': 6,
    'MARKETING': 5,
    'IT_ADMIN': 5,
    'CSR': 4,
    'WAREHOUSE_OPERATOR': 3,
    'READ_ONLY': 1,
    'VENDOR': 2,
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
    """ROLE_HIERARCHY[role] >= 7"""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return ROLE_HIERARCHY.get(request.user.role, 0) >= 7


class IsFinanceOrAbove(IsNexusAuthenticated):
    """ROLE_HIERARCHY[role] >= 6 or role == FINANCE_MANAGER"""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        role = request.user.role
        return ROLE_HIERARCHY.get(role, 0) >= 6 or role == 'FINANCE_MANAGER'


class IsITAdminOrAbove(IsNexusAuthenticated):
    """ROLE_HIERARCHY[role] >= 8 or role == IT_ADMIN"""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        role = request.user.role
        return ROLE_HIERARCHY.get(role, 0) >= 8 or role == 'IT_ADMIN'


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
