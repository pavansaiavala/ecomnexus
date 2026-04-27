/**
 * Role-Based Access Control Utilities
 *
 * Role hierarchy (highest to lowest):
 * OWNER = 9
 * SUPER_ADMIN = 8
 * OPS_MANAGER = 7
 * WAREHOUSE_OPERATOR = 6
 * CSR = 5
 * FINANCE_MANAGER = 4
 * MARKETING = 3
 * IT_ADMIN = 2
 * READ_ONLY = 1
 */

/** Flat module-level access map — primary source of truth for sidebar gating */
export const MODULE_ACCESS: Record<string, string[]> = {
  orders:     ['OWNER','SUPER_ADMIN','OPS_MANAGER','WAREHOUSE_OPERATOR','CSR','FINANCE_MANAGER','READ_ONLY'],
  products:   ['OWNER','SUPER_ADMIN','OPS_MANAGER','WAREHOUSE_OPERATOR','CSR','MARKETING','READ_ONLY'],
  inventory:  ['OWNER','SUPER_ADMIN','OPS_MANAGER','WAREHOUSE_OPERATOR','FINANCE_MANAGER','READ_ONLY'],
  warehouse:  ['OWNER','SUPER_ADMIN','OPS_MANAGER','WAREHOUSE_OPERATOR','IT_ADMIN','READ_ONLY'],
  customers:  ['OWNER','SUPER_ADMIN','OPS_MANAGER','CSR','FINANCE_MANAGER','MARKETING','READ_ONLY'],
  finance:    ['OWNER','SUPER_ADMIN','OPS_MANAGER','FINANCE_MANAGER','IT_ADMIN','READ_ONLY'],
  logistics:  ['OWNER','SUPER_ADMIN','OPS_MANAGER','WAREHOUSE_OPERATOR','FINANCE_MANAGER','IT_ADMIN','READ_ONLY'],
  returns:    ['OWNER','SUPER_ADMIN','OPS_MANAGER','WAREHOUSE_OPERATOR','CSR','FINANCE_MANAGER','READ_ONLY'],
  vendors:    ['OWNER','SUPER_ADMIN','OPS_MANAGER','FINANCE_MANAGER','IT_ADMIN','READ_ONLY'],
  zeron:      ['OWNER','SUPER_ADMIN','OPS_MANAGER','FINANCE_MANAGER','MARKETING','IT_ADMIN','READ_ONLY'],
  marketplace:['OWNER','SUPER_ADMIN','OPS_MANAGER','MARKETING','IT_ADMIN','READ_ONLY'],
  b2b:        ['OWNER','SUPER_ADMIN','OPS_MANAGER','CSR','FINANCE_MANAGER','READ_ONLY'],
  engagement: ['OWNER','SUPER_ADMIN','OPS_MANAGER','CSR','MARKETING','READ_ONLY'],
  tickets:    ['OWNER','SUPER_ADMIN','OPS_MANAGER','CSR','READ_ONLY'],
  reports:    ['OWNER','SUPER_ADMIN','OPS_MANAGER','FINANCE_MANAGER','MARKETING','IT_ADMIN','READ_ONLY'],
  settings:   ['OWNER','SUPER_ADMIN','IT_ADMIN'],
  team:       ['OWNER','SUPER_ADMIN','IT_ADMIN'],
};

export function hasModuleAccess(role: string, module: string): boolean {
  return MODULE_ACCESS[module]?.includes(role) ?? false;
}

export type UserRole =
  | 'OWNER'
  | 'SUPER_ADMIN'
  | 'OPS_MANAGER'
  | 'WAREHOUSE_OPERATOR'
  | 'CSR'
  | 'FINANCE_MANAGER'
  | 'MARKETING'
  | 'IT_ADMIN'
  | 'READ_ONLY';

interface PermissionConfig {
  view?: UserRole[];
  create?: UserRole[];
  edit?: UserRole[];
  delete?: UserRole[];
}

const MODULE_PERMISSIONS: Record<string, PermissionConfig> = {
  dashboard: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'CSR', 'FINANCE_MANAGER', 'MARKETING', 'IT_ADMIN', 'READ_ONLY'],
  },
  orders: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'CSR', 'FINANCE_MANAGER', 'READ_ONLY'],
    create: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER'],
    edit: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR'],
    delete: ['OWNER', 'SUPER_ADMIN'],
  },
  products: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'CSR', 'MARKETING', 'READ_ONLY'],
    create: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'MARKETING'],
    edit: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'MARKETING'],
    delete: ['OWNER', 'SUPER_ADMIN'],
  },
  inventory: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'FINANCE_MANAGER', 'READ_ONLY'],
    create: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR'],
    edit: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR'],
  },
  customers: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR', 'MARKETING', 'READ_ONLY'],
    create: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR'],
    edit: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR'],
  },
  warehouse: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'READ_ONLY'],
    create: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR'],
    edit: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR'],
  },
  logistics: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'FINANCE_MANAGER', 'IT_ADMIN', 'READ_ONLY'],
  },
  returns: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR', 'FINANCE_MANAGER', 'READ_ONLY'],
    create: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR'],
    edit: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR'],
  },
  vendors: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'FINANCE_MANAGER', 'IT_ADMIN', 'READ_ONLY'],
    create: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER'],
    edit: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'FINANCE_MANAGER'],
  },
  finance: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'FINANCE_MANAGER', 'IT_ADMIN', 'READ_ONLY'],
    create: ['OWNER', 'SUPER_ADMIN', 'FINANCE_MANAGER'],
    edit: ['OWNER', 'SUPER_ADMIN', 'FINANCE_MANAGER'],
  },
  zeron: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'FINANCE_MANAGER', 'MARKETING', 'IT_ADMIN'],
  },
  settings: {
    view: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
    create: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
    edit: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
  },
  team: {
    view: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
    create: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
    edit: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
    delete: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
  },
  reports: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'FINANCE_MANAGER', 'MARKETING', 'IT_ADMIN', 'READ_ONLY'],
  },
  marketplace: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'MARKETING', 'IT_ADMIN', 'READ_ONLY'],
  },
  b2b: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR', 'FINANCE_MANAGER', 'READ_ONLY'],
  },
  engagement: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR', 'MARKETING', 'READ_ONLY'],
    create: ['OWNER', 'SUPER_ADMIN', 'MARKETING'],
    edit: ['OWNER', 'SUPER_ADMIN', 'MARKETING'],
  },
  tickets: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR', 'READ_ONLY'],
    create: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR'],
    edit: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR'],
  },
  flows: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'IT_ADMIN'],
    create: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER'],
    edit: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER'],
    delete: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER'],
  },
  workflows: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'IT_ADMIN'],
    create: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER'],
    edit: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER'],
    delete: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER'],
  },
  promotions: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'MARKETING', 'CSR'],
    create: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'MARKETING'],
    edit: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'MARKETING'],
    delete: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'MARKETING'],
  },
  pos: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'CSR'],
    create: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'CSR'],
    edit: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR'],
    delete: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR'],
  },
  warranty: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'CSR'],
    create: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'CSR'],
    edit: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'CSR'],
    delete: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER'],
  },
  erp: {
    view: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN', 'OPS_MANAGER'],
    create: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
    edit: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
    delete: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
  },
  connections: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'IT_ADMIN', 'READ_ONLY'],
    create: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
    edit: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
    delete: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
  },
  fastCommerce: {
    view: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR'],
    create: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR'],
    edit: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR'],
    delete: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER'],
  },
};

export const hasAccess = (
  role: UserRole | undefined,
  module: string,
  action: 'view' | 'create' | 'edit' | 'delete' = 'view'
): boolean => {
  if (!role) return false;
  
  const config = MODULE_PERMISSIONS[module];
  if (!config) return false;
  
  const allowedRoles = config[action] || [];
  return allowedRoles.includes(role);
};

// Sidebar visibility config
export const SIDEBAR_MODULES: Record<string, UserRole[]> = {
  dashboard: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'CSR', 'FINANCE_MANAGER', 'MARKETING', 'IT_ADMIN', 'READ_ONLY'],
  orders: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'CSR', 'FINANCE_MANAGER', 'READ_ONLY'],
  products: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'CSR', 'MARKETING', 'READ_ONLY'],
  inventory: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'FINANCE_MANAGER', 'READ_ONLY'],
  customers: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR', 'MARKETING', 'READ_ONLY'],
  warehouse: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'IT_ADMIN', 'READ_ONLY'],
  logistics: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'WAREHOUSE_OPERATOR', 'FINANCE_MANAGER', 'IT_ADMIN', 'READ_ONLY'],
  returns: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR', 'FINANCE_MANAGER', 'READ_ONLY'],
  vendors: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'FINANCE_MANAGER', 'IT_ADMIN', 'READ_ONLY'],
  finance: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'FINANCE_MANAGER', 'IT_ADMIN', 'READ_ONLY'],
  zeron: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'FINANCE_MANAGER', 'MARKETING', 'IT_ADMIN'],
  reports: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'FINANCE_MANAGER', 'MARKETING', 'IT_ADMIN', 'READ_ONLY'],
  team: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
  settings: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
  marketplace: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'MARKETING', 'IT_ADMIN', 'READ_ONLY'],
  b2b: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR', 'FINANCE_MANAGER', 'READ_ONLY'],
  engagement: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR', 'MARKETING', 'READ_ONLY'],
  tickets: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR', 'READ_ONLY'],
  users: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
  flows: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'IT_ADMIN'],
  workflows: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'IT_ADMIN'],
  promotions: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'MARKETING'],
  pos: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER'],
  warranty: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'CSR'],
  erp: ['OWNER', 'SUPER_ADMIN', 'IT_ADMIN'],
  fastCommerce: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER'],
  connections: ['OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'IT_ADMIN', 'READ_ONLY'],
};

export const canViewSidebarItem = (role: UserRole | undefined, module: string): boolean => {
  if (!role) return false;
  // OWNER sees every sidebar entry, even modules not explicitly listed
  if (role === 'OWNER') return true;
  const allowed = SIDEBAR_MODULES[module] || [];
  return allowed.includes(role);
};

// Check if role is read-only
export const isReadOnly = (role: UserRole | undefined): boolean => {
  return role === 'READ_ONLY';
};

// Check if user can perform mutations
export const canMutate = (role: UserRole | undefined): boolean => {
  if (!role) return false;
  return role !== 'READ_ONLY';
};

// Get role level for hierarchy checks
const ROLE_LEVELS: Record<UserRole, number> = {
  OWNER: 9,
  SUPER_ADMIN: 8,
  OPS_MANAGER: 7,
  WAREHOUSE_OPERATOR: 6,
  CSR: 5,
  FINANCE_MANAGER: 4,
  MARKETING: 3,
  IT_ADMIN: 2,
  READ_ONLY: 1,
};

export const hasHigherOrEqualRole = (userRole: UserRole, targetRole: UserRole): boolean => {
  return ROLE_LEVELS[userRole] >= ROLE_LEVELS[targetRole];
};

export const getRoleLevel = (role: UserRole): number => {
  return ROLE_LEVELS[role] || 0;
};
