import { useAuth } from '../contexts/AuthContext';
import { hasAccess, canViewSidebarItem, type UserRole } from '../utils/rbac';

/**
 * usePermission — thin facade over the existing rbac utilities.
 * Delegates to the canonical MODULE_PERMISSIONS / SIDEBAR_MODULES tables
 * already defined in utils/rbac.ts so there is a single source of truth.
 */
export function usePermission() {
  const { user } = useAuth();
  const isSuperuser = !!(user as any)?.is_superuser;
  const role = (user?.role as UserRole | undefined);

  if (isSuperuser) {
    return {
      canView:   (_module: string) => true,
      canCreate: (_module: string) => true,
      canEdit:   (_module: string) => true,
      canDelete: (_module: string) => true,
    };
  }

  return {
    canView:   (module: string) => canViewSidebarItem(role, module),
    canCreate: (module: string) => hasAccess(role, module, 'create'),
    canEdit:   (module: string) => hasAccess(role, module, 'edit'),
    canDelete: (module: string) => hasAccess(role, module, 'delete'),
  };
}
