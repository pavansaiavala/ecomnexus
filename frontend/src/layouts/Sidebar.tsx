import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { canViewSidebarItem, type UserRole } from '../utils/rbac';
import api from '../services/api';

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

const VendorsIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <path d="M3 7h14M5 7V5a2 2 0 012-2h6a2 2 0 012 2v2M8 17v-4h4v4"/><rect x="2" y="7" width="16" height="10" rx="2"/>
  </svg>
);

const MarketplaceIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <path d="M2 4h16l-1.5 6H3.5L2 4zM3.5 10v6h13v-6"/><path d="M8 10v6M12 10v6"/>
  </svg>
);

const B2BIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <rect x="2" y="6" width="6" height="8" rx="1.5"/><rect x="12" y="6" width="6" height="8" rx="1.5"/>
    <path d="M8 10h4"/>
  </svg>
);

const EngagementIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <path d="M10 3l2 4 4.5.5-3.25 3.2.8 4.5L10 13l-4.05 2.2.8-4.5L3.5 7.5 8 7z"/>
  </svg>
);

const TicketsIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <path d="M2 6a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H4a2 2 0 01-2-2v-2a2 2 0 000-4V6z"/>
  </svg>
);

const FlowsIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <path d="M4 4h3v6H4zM9 4h3v4H9zM14 4h3v8h-3zM4 12h3v4H4zM9 10h3v6H9z"/>
  </svg>
);

const WorkflowsIcon = ({ active }: { active?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4" style={{ opacity: active ? 1 : 0.7 }}>
    <circle cx="4" cy="4" r="2"/><circle cx="16" cy="4" r="2"/><circle cx="10" cy="16" r="2"/>
    <path d="M4 6v3a2 2 0 002 2h2M16 6v3a2 2 0 01-2 2h-2M10 11v3"/>
  </svg>
);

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
  vendors: VendorsIcon,
  marketplace: MarketplaceIcon,
  b2b: B2BIcon,
  engagement: EngagementIcon,
  tickets: TicketsIcon,
  flows: FlowsIcon,
  workflows: WorkflowsIcon,
};

// All possible navigation sections with their items
const allSections: { title: string; items: { id: string; label: string }[] }[] = [
  {
    title: 'General',
    items: [
      { id: 'dashboard', label: 'Dashboard' },
      { id: 'orders', label: 'Orders' },
      { id: 'products', label: 'Products' },
      { id: 'inventory', label: 'Inventory' },
      { id: 'customers', label: 'Customers' },
    ],
  },
  {
    title: 'Fulfilment',
    items: [
      { id: 'warehouse', label: 'Warehouse' },
      { id: 'logistics', label: 'Logistics' },
      { id: 'returns', label: 'Returns' },
    ],
  },
  {
    title: 'Commerce',
    items: [
      { id: 'vendors', label: 'Vendors' },
      { id: 'marketplace', label: 'Marketplace' },
      { id: 'b2b', label: 'B2B Portal' },
      { id: 'engagement', label: 'Engagement' },
    ],
  },
  {
    title: 'Finance & AI',
    items: [
      { id: 'finance', label: 'Finance' },
      { id: 'zeron', label: 'Zeron AI' },
      { id: 'reports', label: 'Reports' },
    ],
  },
  {
    title: 'Automation',
    items: [
      { id: 'flows', label: 'Order Flows' },
      { id: 'workflows', label: 'Workflow Rules' },
    ],
  },
  {
    title: 'Support',
    items: [
      { id: 'tickets', label: 'Tickets' },
    ],
  },
  {
    title: 'Admin',
    items: [
      { id: 'users', label: 'Team & Roles' },
      { id: 'settings', label: 'Settings' },
    ],
  },
];

export default function Sidebar({ currentView, onNavigate }: SidebarProps) {
  const { user, logout } = useAuth();
  const userRole = user?.role as UserRole | undefined;
  
  // Badge counts from API
  const [badgeCounts, setBadgeCounts] = useState({ orders: 0, inventory: 0 });
  
  useEffect(() => {
    const fetchBadgeCounts = async () => {
      try {
        // Fetch pending orders count
        const ordersRes = await api.orders.list({ params: { status: 'PENDING', page_size: 1 } });
        // Fetch low stock count  
        const inventoryRes = await api.inventory.list({ params: { low_stock: 1, page_size: 1 } });
        setBadgeCounts({
          orders: ordersRes.count || 0,
          inventory: inventoryRes.count || 0,
        });
      } catch { /* silently fail */ }
    };
    fetchBadgeCounts();
    // Refresh every 5 minutes
    const interval = setInterval(fetchBadgeCounts, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  // Filter sections based on user role
  const filteredSections = allSections
    .map(section => ({
      ...section,
      items: section.items.filter(item => canViewSidebarItem(userRole, item.id)),
    }))
    .filter(section => section.items.length > 0);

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
        {filteredSections.map((section) => (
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
                      position: 'relative',
                      border: 'none',
                      width: '100%',
                      textAlign: 'left',
                      cursor: 'pointer'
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
                    {item.id === 'orders' && badgeCounts.orders > 0 && (
                      <span
                        className="ml-auto text-white font-bold"
                        style={{
                          fontSize: '9px',
                          padding: '2px 6px',
                          borderRadius: '10px',
                          fontFamily: 'var(--mono)',
                          lineHeight: 1.4,
                          background: 'var(--red)'
                        }}
                      >
                        {badgeCounts.orders > 99 ? '99+' : badgeCounts.orders}
                      </span>
                    )}
                    {item.id === 'inventory' && badgeCounts.inventory > 0 && (
                      <span
                        className="ml-auto text-white font-bold"
                        style={{
                          fontSize: '9px',
                          padding: '2px 6px',
                          borderRadius: '10px',
                          fontFamily: 'var(--mono)',
                          lineHeight: 1.4,
                          background: 'var(--amber)'
                        }}
                      >
                        {badgeCounts.inventory > 99 ? '99+' : badgeCounts.inventory}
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
