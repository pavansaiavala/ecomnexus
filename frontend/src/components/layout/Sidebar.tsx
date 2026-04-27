import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Warehouse,
  Users,
  Truck,
  RotateCcw,
  Landmark,
  TicketCheck,
  Brain,
  BarChart3,
  Settings,
  UserCog,
  X,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useModules } from '../../contexts/ModuleContext';

interface SidebarProps {
  currentView: string;
  onNavigate: (view: string) => void;
  open: boolean;
  onClose: () => void;
}

interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  module?: string;
  badge?: number;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const iconClass = 'h-5 w-5';

const sections: NavSection[] = [
  {
    title: 'GENERAL',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className={iconClass} />, module: 'dashboard' },
      { id: 'orders', label: 'Orders', icon: <ShoppingCart className={iconClass} />, module: 'orders' },
      { id: 'products', label: 'Products', icon: <Package className={iconClass} />, module: 'products' },
      { id: 'inventory', label: 'Inventory', icon: <Warehouse className={iconClass} />, module: 'inventory' },
      { id: 'customers', label: 'Customers', icon: <Users className={iconClass} />, module: 'customers' },
    ],
  },
  {
    title: 'OPERATIONS',
    items: [
      { id: 'logistics', label: 'Logistics', icon: <Truck className={iconClass} />, module: 'logistics' },
      { id: 'returns', label: 'Returns', icon: <RotateCcw className={iconClass} />, module: 'returns' },
      { id: 'finance', label: 'Finance', icon: <Landmark className={iconClass} />, module: 'finance' },
      { id: 'tickets', label: 'Tickets', icon: <TicketCheck className={iconClass} />, module: 'tickets' },
    ],
  },
  {
    title: 'INTELLIGENCE',
    items: [
      { id: 'zeron', label: 'Zeron AI', icon: <Brain className={iconClass} /> },
      { id: 'reports', label: 'Reports', icon: <BarChart3 className={iconClass} />, module: 'reports' },
    ],
  },
  {
    title: 'ADMIN',
    items: [
      { id: 'settings', label: 'Settings', icon: <Settings className={iconClass} />, module: 'settings' },
      { id: 'users', label: 'Users', icon: <UserCog className={iconClass} /> },
    ],
  },
];

export default function Sidebar({ currentView, onNavigate, open, onClose }: SidebarProps) {
  const { hasModule } = useModules();

  return (
    <>
      {/* Mobile overlay */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={cn(
          'fixed top-0 left-0 z-50 h-full w-64 flex flex-col transition-transform duration-200',
          'lg:translate-x-0 lg:z-30'
        )}
        style={{
          background: 'var(--bg-elevated)',
          borderRight: '1px solid var(--border)',
          width: 'var(--sidebar-width)',
          transform: open ? 'translateX(0)' : 'translateX(-100%)',
        }}
      >
        {/* Brand */}
        <div className="flex items-center justify-between px-6 py-5"
          style={{ borderBottom: '1px solid var(--border-light)' }}
        >
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 flex items-center justify-center"
              style={{ borderRadius: 'var(--radius)', background: 'var(--text-primary)' }}
            >
              <span className="text-white font-bold text-lg">N</span>
            </div>
            <div>
              <h1 className="text-lg font-bold leading-none" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-heading)' }}>Nexus</h1>
              <p className="text-[10px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>OMS Platform</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close sidebar"
            className="p-1 lg:hidden"
            style={{ borderRadius: 'var(--radius-sm)', color: 'var(--text-muted)' }}
            onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-secondary)'}
            onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {sections.map((section) => {
            const visibleItems = section.items.filter(
              (item) => !item.module || hasModule(item.module)
            );
            if (visibleItems.length === 0) return null;

            return (
              <div key={section.title}>
                <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-widest"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {section.title}
                </p>
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const active = currentView === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          onNavigate(item.id);
                          onClose();
                        }}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium transition'
                        )}
                        style={{
                          borderRadius: 'var(--radius-sm)',
                          background: active ? 'var(--accent-soft)' : 'transparent',
                          color: active ? 'var(--accent-dark)' : 'var(--text-secondary)',
                        }}
                        onMouseEnter={(e) => {
                          if (!active) e.currentTarget.style.background = 'var(--bg-secondary)';
                        }}
                        onMouseLeave={(e) => {
                          if (!active) e.currentTarget.style.background = 'transparent';
                        }}
                      >
                        <span aria-hidden="true" style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}>{item.icon}</span>
                        <span className="flex-1 text-left">{item.label}</span>
                        {item.badge != null && item.badge > 0 && (
                          <span className="text-white text-[10px] font-bold px-1.5 py-0.5 min-w-[18px] text-center"
                            style={{ background: 'var(--red)', borderRadius: '9999px' }}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Footer */}
        <div className="px-6 py-4" style={{ borderTop: '1px solid var(--border-light)' }}>
          <p className="text-[10px] text-center" style={{ color: 'var(--text-muted)' }}>Nexus OMS v1.0</p>
        </div>
      </aside>
    </>
  );
}
