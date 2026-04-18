import { useAuth } from '../contexts/AuthContext';
import { 
  hasAccess, 
  canViewSidebarItem, 
  isReadOnly, 
  canMutate,
  hasHigherOrEqualRole,
  getRoleLevel,
  type UserRole 
} from '../utils/rbac';

export const useRBAC = () => {
  const { user } = useAuth();
  const role = user?.role as UserRole | undefined;

  return {
    role,
    user,
    hasAccess: (module: string, action?: 'view' | 'create' | 'edit' | 'delete') => 
      hasAccess(role, module, action),
    canViewSidebarItem: (module: string) => canViewSidebarItem(role, module),
    isReadOnly: () => isReadOnly(role),
    canMutate: () => canMutate(role),
    hasHigherOrEqualRole: (targetRole: UserRole) => 
      role ? hasHigherOrEqualRole(role, targetRole) : false,
    getRoleLevel: () => role ? getRoleLevel(role) : 0,
  };
};

export default useRBAC;
