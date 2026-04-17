import { useAuth } from '../contexts/AuthContext';

interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
  badgeVariant?: 'red' | 'amber';
}

interface NavSection {
  title: string;
  items: NavItem[];
}

interface SidebarProps {
  currentView: string;
  onNavigate: (view: string) => void;
}

// Icons - exact from HTML
const DashboardIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <rect x="2" y="2" width="7" height="7" rx="1.5"/><rect x="11" y="2" width="7" height="7" rx="1.5"/>
    <rect x="2" y="11" width="7" height="7" rx="1.5"/><rect x="11" y="11" width="7" height="7" rx="1.5"/>
  </svg>
);

const OrdersIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <path d="M3 5h14M6 10h8M9 15h2"/>
  </svg>
);

const ProductsIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <rect x="3" y="3" width="14" height="14" rx="2"/><path d="M7 7h6M7 11h4"/>
  </svg>
);

const InventoryIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <path d="M2 7l8-4 8 4v8l-8 4-8-4V7z"/>
  </svg>
);

const CustomersIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <rect x="3" y="5" width="14" height="12" rx="2"/><path d="M7 5V4a3 3 0 016 0v1"/>
  </svg>
);

const WarehouseIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <path d="M16 8l-1.5-4H5.5L4 8"/><rect x="2" y="8" width="16" height="9" rx="2"/><path d="M8 17v-3h4v3"/>
  </svg>
);

const LogisticsIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <path d="M3 10h14M13 6l4 4-4 4"/>
  </svg>
);

const ReturnsIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <path d="M10 3v14M3 10l7 7 7-7"/>
  </svg>
);

const FinanceIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <path d="M10 2v2M10 16v2M4.22 4.22l1.42 1.42M14.36 14.36l1.42 1.42M2 10h2M16 10h2"/><circle cx="10" cy="10" r="4"/>
  </svg>
);

const ZeronIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <path d="M10 3c-3.866 0-7 3.134-7 7a7 7 0 0012 4.899M16.5 10.5a6.5 6.5 0 01-.5 2.5"/><circle cx="10" cy="10" r="2"/>
  </svg>
);

const ReportsIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <path d="M4 4h12v8H4zM8 16h4M10 12v4"/>
  </svg>
);

const UsersIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <circle cx="10" cy="7" r="3"/><path d="M4 18c0-3.314 2.686-6 6-6s6 2.686 6 6"/>
  </svg>
);

const SettingsIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <circle cx="10" cy="10" r="3"/><path d="M10 3v2M10 15v2M3 10h2M15 10h2M4.93 4.93l1.41 1.41M13.66 13.66l1.41 1.41"/>
  </svg>
);

const sections: NavSection[] = [
  {
    title: 'General',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: null },
      { id: 'orders', label: 'Orders', icon: null, badge: 12, badgeVariant: 'red' },
      { id: 'products', label: 'Products', icon: null },
      { id: 'inventory', label: 'Inventory', icon: null, badge: 3, badgeVariant: 'amber' },
      { id: 'customers', label: 'Customers', icon: null },
    ],
  },
  {
    title: 'Fulfilment',
    items: [
      { id: 'warehouse', label: 'Warehouse', icon: null },
      { id: 'logistics', label: 'Logistics', icon: null },
      { id: 'returns', label: 'Returns', icon: null },
    ],
  },
  {
    title: 'Finance & AI',
    items: [
      { id: 'finance', label: 'Finance', icon: null },
      { id: 'zeron', label: 'Zeron AI', icon: null },
      { id: 'reports', label: 'Reports', icon: null },
    ],
  },
  {
    title: 'Admin',
    items: [
      { id: 'users', label: 'Team & Roles', icon: null },
      { id: 'settings', label: 'Settings', icon: null },
    ],
  },
];

const iconMap: Record<string, React.FC<{ active?: boolean }>> = {
  dashboard: DashboardIcon,
  orders: OrdersIcon,
  products: ProductsIcon,
  inventory: InventoryIcon,
  customers: CustomersIcon,
  warehouse: WarehouseIcon,
  logistics: LogisticsIcon,
  returns: ReturnsIcon,
  finance: FinanceIcon,
  zeron: ZeronIcon,
  reports: ReportsIcon,
  users: UsersIcon,
  settings: SettingsIcon,
};

export default function Sidebar({ currentView, onNavigate }: SidebarProps) {
  const { user, logout } = useAuth();
  
  const fullName = user ? `${user.first_name} ${user.last_name}`.trim() : 'User';
  const initials = fullName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  
  return (
    <aside 
      className="flex flex-col h-screen sticky top-0 overflow-hidden flex-shrink-0"
      style={{ 
        width: '230px', 
        minWidth: '230px',
        background: 'var(--sidebar-bg)'
      }}
    >
      {/* Brand */}
      <div 
        className="flex items-center gap-2.5 flex-shrink-0"
        style={{ 
          padding: '22px 20px 18px',
          borderBottom: '1px solid rgba(255,255,255,0.06)'
        }}
      >
        <div 
          className="flex items-center justify-center flex-shrink-0"
          style={{ 
            width: '32px', 
            height: '32px', 
            background: 'var(--orange)', 
            borderRadius: '8px' 
          }}
        >
          <svg viewBox="0 0 20 20" style={{ width: '18px', height: '18px', fill: 'white' }}>
            <path d="M10 2L3 7v11h14V7L10 2zm0 2.5l5 3.5v8H5V8l5-3.5z"/>
          </svg>
        </div>
        <div>
          <div style={{ fontSize: '15px', fontWeight: 700, color: '#fff', letterSpacing: '-0.3px' }}>Nexus OMS</div>
          <div style={{ fontSize: '10px', color: 'var(--sidebar-text)', letterSpacing: '0.05em', textTransform: 'uppercase', marginTop: '1px' }}>Platform v2.0</div>
        </div>
      </div>
      
      {/* Navigation */}
      <nav 
        className="flex-1 overflow-y-auto scrollbar-hide flex flex-col"
        style={{ padding: '16px 12px', gap: '4px' }}
      >
        {sections.map((section) => (
          <div key={section.title}>
            <div 
              style={{ 
                fontSize: '9.5px', 
                fontWeight: 600, 
                letterSpacing: '0.1em', 
                textTransform: 'uppercase', 
                color: 'rgba(255,255,255,0.22)', 
                padding: '10px 10px 6px',
                marginTop: '4px'
              }}
            >
              {section.title}
            </div>
            <div className="flex flex-col" style={{ gap: '0.5px' }}>
              {section.items.map((item) => {
                const isActive = currentView === item.id;
                const IconComponent = iconMap[item.id];
                return (
                  <button
                    key={item.id}
                    onClick={() => onNavigate(item.id)}
                    className="flex items-center gap-2.5 cursor-pointer transition-all"
                    style={{
                      padding: '9px 10px',
                      borderRadius: '8px',
                      color: isActive ? '#fff' : 'var(--sidebar-text)',
                      fontSize: '13px',
                      fontWeight: 500,
                      background: isActive ? 'rgba(255,107,53,0.12)' : 'transparent',
                      position: 'relative'
                    }}
                    onMouseEnter={(e) => {
                      if (!isActive) {
                        e.currentTarget.style.background = 'rgba(255,255,255,0.06)';
                        e.currentTarget.style.color = '#d4d4d4';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!isActive) {
                        e.currentTarget.style.background = 'transparent';
                        e.currentTarget.style.color = 'var(--sidebar-text)';
                      }
                    }}
                  >
                    <span style={{ color: isActive ? 'var(--orange)' : undefined }}>
                      {IconComponent && <IconComponent active={isActive} />}
                    </span>
                    <span className="flex-1 text-left">{item.label}</span>
                    {item.badge && (
                      <span 
                        className="ml-auto text-white font-bold"
                        style={{
                          fontSize: '9px',
                          padding: '2px 6px',
                          borderRadius: '10px',
                          fontFamily: 'var(--mono)',
                          lineHeight: 1.4,
                          background: item.badgeVariant === 'amber' ? 'var(--amber)' : 'var(--red)'
                        }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      
      {/* User Footer */}
      <div 
        className="flex items-center gap-2.5 cursor-pointer transition-opacity hover:opacity-80 flex-shrink-0"
        style={{ 
          padding: '14px 12px',
          borderTop: '1px solid rgba(255,255,255,0.06)'
        }}
        onClick={logout}
      >
        <div 
          className="flex items-center justify-center flex-shrink-0"
          style={{ 
            width: '32px', 
            height: '32px', 
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #ff6b35 0%, #f59e0b 100%)',
            fontSize: '12px',
            fontWeight: 700,
            color: 'white'
          }}
        >
          {initials}
        </div>
        <div className="flex-1 min-w-0">
          <div style={{ fontSize: '12.5px', fontWeight: 600, color: '#e0e0e0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {fullName}
          </div>
          <div style={{ fontSize: '10.5px', color: 'var(--sidebar-text)' }}>
            {user?.role?.replace(/_/g, ' ') || 'Owner'}
          </div>
        </div>
        <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5">
          <path d="M4 8l6 6 6-6"/>
        </svg>
      </div>
    </aside>
  );
}
