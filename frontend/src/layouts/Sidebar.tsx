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

// Icon Components using the new design style
const DashboardIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <rect x="3" y="3" width="7" height="7" rx="1"/>
    <rect x="14" y="3" width="7" height="7" rx="1"/>
    <rect x="14" y="14" width="7" height="7" rx="1"/>
    <rect x="3" y="14" width="7" height="7" rx="1"/>
  </svg>
);

const OrdersIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/>
    <line x1="3" y1="6" x2="21" y2="6"/>
    <path d="M16 10a4 4 0 0 1-8 0"/>
  </svg>
);

const ProductsIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
    <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
    <line x1="12" y1="22.08" x2="12" y2="12"/>
  </svg>
);

const InventoryIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <path d="M12 2L2 7l10 5 10-5-10-5z"/>
    <path d="M2 17l10 5 10-5"/>
    <path d="M2 12l10 5 10-5"/>
  </svg>
);

const CustomersIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
    <circle cx="9" cy="7" r="4"/>
    <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
    <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
  </svg>
);

const WarehouseIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
    <polyline points="9 22 9 12 15 12 15 22"/>
  </svg>
);

const LogisticsIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <rect x="1" y="3" width="15" height="13"/>
    <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/>
    <circle cx="5.5" cy="18.5" r="2.5"/>
    <circle cx="18.5" cy="18.5" r="2.5"/>
  </svg>
);

const ReturnsIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9z"/>
    <polyline points="9 22 9 12 15 12 15 22"/>
    <path d="M16 4l-4 4-4-4"/>
  </svg>
);

const FinanceIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <line x1="12" y1="1" x2="12" y2="23"/>
    <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
  </svg>
);

const ZeronIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <circle cx="12" cy="12" r="10"/>
    <path d="M12 16v-4"/>
    <path d="M12 8h.01"/>
  </svg>
);

const ReportsIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
    <polyline points="14 2 14 8 20 8"/>
    <line x1="16" y1="13" x2="8" y2="13"/>
    <line x1="16" y1="17" x2="8" y2="17"/>
    <polyline points="10 9 9 9 8 9"/>
  </svg>
);

const UsersIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
    <circle cx="9" cy="7" r="4"/>
    <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
    <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
  </svg>
);

const SettingsIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <circle cx="12" cy="12" r="3"/>
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>
  </svg>
);

const VendorsIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9z"/>
    <polyline points="9 22 9 12 15 12 15 22"/>
  </svg>
);

const MarketplaceIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <path d="M3 3h18v18H3z"/>
    <path d="M3 9h18"/>
    <path d="M9 21V9"/>
  </svg>
);

const B2BIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <rect x="2" y="7" width="20" height="14" rx="2" ry="2"/>
    <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
  </svg>
);

const EngagementIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
  </svg>
);

const TicketsIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
  </svg>
);

const FlowsIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <circle cx="18" cy="5" r="3"/>
    <circle cx="6" cy="12" r="3"/>
    <circle cx="18" cy="19" r="3"/>
    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/>
    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
  </svg>
);

const WorkflowsIcon = ({ active }: { active?: boolean }) => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
    style={{ width: '18px', height: '18px', opacity: active ? 1 : 0.6 }}
  >
    <path d="M4 4h16v16H4z"/>
    <path d="M4 9h16"/>
    <path d="M9 21V9"/>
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
    title: 'Favorites',
    items: [
      { id: 'dashboard', label: 'Dashboard' },
      { id: 'orders', label: 'Orders' },
    ],
  },
  {
    title: 'Main Menu',
    items: [
      { id: 'products', label: 'Products' },
      { id: 'inventory', label: 'Inventory' },
      { id: 'customers', label: 'Customers' },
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
        width: 'var(--sidebar-width)',
        minWidth: 'var(--sidebar-width)',
        background: 'var(--sidebar-bg)',
        borderRight: '1px solid var(--border)',
      }}
    >
      {/* Brand */}
      <div
        className="flex items-center gap-3 flex-shrink-0"
        style={{
          padding: '24px 20px 20px',
        }}
      >
        <div
          className="flex items-center justify-center flex-shrink-0"
          style={{
            width: '34px',
            height: '34px',
            background: 'linear-gradient(135deg, #1a1a1a 0%, #333 100%)',
            borderRadius: '10px',
          }}
        >
          <svg 
            viewBox="0 0 24 24" 
            fill="none" 
            stroke="white" 
            strokeWidth="2" 
            strokeLinecap="round" 
            strokeLinejoin="round"
            style={{ width: '18px', height: '18px' }}
          >
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
          </svg>
        </div>
        <div className="brand-name" style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.5px' }}>
          Nexus OMS
        </div>
      </div>

      {/* Navigation */}
      <nav
        className="flex-1 overflow-y-auto scrollbar-hide flex flex-col"
        style={{ padding: '8px 12px', gap: '2px' }}
      >
        {filteredSections.map((section) => (
          <div key={section.title}>
            <div
              className="nav-section-label"
              style={{
                fontSize: '11px',
                fontWeight: 600,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: 'var(--text-muted)',
                padding: '16px 10px 8px',
              }}
            >
              {section.title}
            </div>
            <div className="flex flex-col" style={{ gap: '2px' }}>
              {section.items.map((item) => {
                const isActive = currentView === item.id;
                const IconComponent = iconMap[item.id];
                return (
                  <button
                    key={item.id}
                    onClick={() => onNavigate(item.id)}
                    className="flex items-center gap-3 cursor-pointer transition-all"
                    style={{
                      padding: '9px 12px',
                      borderRadius: 'var(--radius-xs)',
                      color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                      fontSize: '14px',
                      fontWeight: isActive ? 600 : 500,
                      background: isActive ? 'var(--bg-secondary)' : 'transparent',
                      position: 'relative',
                      border: 'none',
                      width: '100%',
                      textAlign: 'left',
                    }}
                    onMouseEnter={(e) => {
                      if (!isActive) {
                        e.currentTarget.style.background = 'var(--bg-secondary)';
                        e.currentTarget.style.color = 'var(--text-primary)';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!isActive) {
                        e.currentTarget.style.background = 'transparent';
                        e.currentTarget.style.color = 'var(--text-secondary)';
                      }
                    }}
                  >
                    {isActive && (
                      <span
                        style={{
                          position: 'absolute',
                          left: 0,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          width: '3px',
                          height: '20px',
                          background: 'var(--purple)',
                          borderRadius: '0 4px 4px 0',
                        }}
                      />
                    )}
                    <span className="nav-icon">
                      {IconComponent && <IconComponent active={isActive} />}
                    </span>
                    <span className="flex-1 text-left">{item.label}</span>
                    {item.id === 'orders' && badgeCounts.orders > 0 && (
                      <span
                        className="ml-auto text-white font-bold"
                        style={{
                          fontSize: '11px',
                          padding: '2px 7px',
                          borderRadius: '10px',
                          fontFamily: 'var(--mono)',
                          lineHeight: 1.4,
                          background: 'var(--red)',
                        }}
                      >
                        {badgeCounts.orders > 99 ? '99+' : badgeCounts.orders}
                      </span>
                    )}
                    {item.id === 'inventory' && badgeCounts.inventory > 0 && (
                      <span
                        className="ml-auto text-white font-bold"
                        style={{
                          fontSize: '11px',
                          padding: '2px 7px',
                          borderRadius: '10px',
                          fontFamily: 'var(--mono)',
                          lineHeight: 1.4,
                          background: 'var(--amber)',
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

      {/* CTA Card */}
      <div className="sidebar-cta">
        <div className="sidebar-cta-title">Get the extension</div>
        <div className="sidebar-cta-sub">Install browser plugin for quick access</div>
        <div className="sidebar-cta-link">Install Now</div>
      </div>

      {/* User Footer */}
      <div
        className="flex items-center gap-2.5 cursor-pointer transition-opacity hover:opacity-80 flex-shrink-0"
        style={{
          padding: '14px 16px',
          borderTop: '1px solid var(--border)',
        }}
        onClick={logout}
      >
        <img
          src={`https://ui-avatars.com/api/?name=${encodeURIComponent(fullName)}&background=7c3aed&color=fff&size=64`}
          alt=""
          className="avatar"
        />
        <div className="flex-1 min-w-0">
          <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {fullName}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            {user?.role?.replace(/_/g, ' ') || 'Owner'}
          </div>
        </div>
        <svg 
          width="16" 
          height="16" 
          viewBox="0 0 24 24" 
          fill="none" 
          stroke="var(--text-muted)" 
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="5"/>
          <path d="M20.354 15.354A9 9 0 0 1 8.646 3.646 9.003 9.003 0 0 0 12 21a9.003 9.003 0 0 0 8.354-5.646z"/>
        </svg>
      </div>
    </aside>
  );
}
