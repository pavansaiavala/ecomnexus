import type { ReactNode } from 'react';
import { usePermission } from '../../hooks/usePermission';

interface CanDoProps {
  module: string;
  action?: 'view' | 'create' | 'edit' | 'delete';
  children: ReactNode;
  fallback?: ReactNode;
}

export function CanDo({ module, action = 'view', children, fallback = null }: CanDoProps) {
  const { canView, canCreate, canEdit, canDelete } = usePermission();
  const allowed =
    action === 'view'   ? canView(module) :
    action === 'create' ? canCreate(module) :
    action === 'edit'   ? canEdit(module) :
    canDelete(module);
  return allowed ? <>{children}</> : <>{fallback}</>;
}
