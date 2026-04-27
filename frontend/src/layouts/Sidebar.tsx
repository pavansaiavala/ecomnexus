import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { canViewSidebarItem, type UserRole } from '../utils/rbac';
import api from '../services/api';

interface SidebarProps {
  currentView: string;
  onNavigate: (view: string) => void;
  isOpen?: boolean;
  onOverlayClick?: () => void;
  onToggleDemo?: () => void;
  demoOpen?: boolean;
}

// Icon Components — clean stroke style, inherit currentColor
const DashboardIcon = () => (
  <svg viewBox="0 0 20 20" fill="currentColor">
    <rect x="2" y="2" width="7" height="7" rx="1.5" />
    <rect x="11" y="2" width="7" height="7" rx="1.5" />
    <rect x="2" y="11" width="7" height="7" rx="1.5" />
    <rect x="11" y="11" width="7" height="7" rx="1.5" />
  </svg>
);

const OrdersIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 5h14M6 10h8M9 15h2" />
  </svg>
);

const ProductsIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="14" height="14" rx="2" />
    <path d="M7 7h6M7 11h4" />
  </svg>
);

const InventoryIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 7l8-4 8 4v8l-8 4-8-4V7z" />
    <path d="M2 7l8 4 8-4M10 11v8" />
  </svg>
);

const CustomersIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="10" cy="7" r="3" />
    <path d="M4 18c0-3.314 2.686-6 6-6s6 2.686 6 6" />
  </svg>
);

const WarehouseIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M16 8l-1.5-4H5.5L4 8" />
    <rect x="2" y="8" width="16" height="9" rx="2" />
    <path d="M8 17v-3h4v3" />
  </svg>
);

const LogisticsIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 10h14M13 6l4 4-4 4" />
  </svg>
);

const ReturnsIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10 3v14M3 10l7 7 7-7" />
  </svg>
);

const FinanceIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="10" cy="10" r="7" />
    <path d="M10 6v8M7.5 8.5h4a1.5 1.5 0 010 3h-3a1.5 1.5 0 000 3h4.5" />
  </svg>
);

const ZeronIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 3L3 11h6l-1 6 8-8h-6l1-6z" />
  </svg>
);

const ReportsIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="14" height="14" rx="2" />
    <path d="M7 13V9M10 13V7M13 13v-2" />
  </svg>
);

const UsersIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="10" cy="7" r="3" />
    <path d="M4 18c0-3.314 2.686-6 6-6s6 2.686 6 6" />
  </svg>
);

const SettingsIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="10" cy="10" r="3" />
    <path d="M10 3v2M10 15v2M3 10h2M15 10h2M4.93 4.93l1.41 1.41M13.66 13.66l1.41 1.41M4.93 15.07l1.41-1.41M13.66 6.34l1.41-1.41" />
  </svg>
);

const VendorsIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 6l7-3 7 3v9l-7 3-7-3V6z" />
    <path d="M3 6l7 3 7-3M10 9v9" />
  </svg>
);

const MarketplaceIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="14" height="14" rx="2" />
    <path d="M3 8h14M8 17V8" />
  </svg>
);

const B2BIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="6" width="16" height="11" rx="2" />
    <path d="M13 17V5a1.5 1.5 0 00-1.5-1.5h-3A1.5 1.5 0 007 5v12" />
  </svg>
);

const EngagementIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17 8.5a4 4 0 00-6.5-3.1A4 4 0 003 8.5c0 4 7 9 7 9s7-5 7-9z" />
  </svg>
);

const TicketsIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17 10a7 7 0 01-.75 3.17A7 7 0 019.83 17a7 7 0 01-3.17-.75L3 17.5l1.25-3.67A7 7 0 013.5 10.67v-.5A7 7 0 0110.5 3h.5a7 7 0 017 7v0z" />
  </svg>
);

const FlowsIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="15" cy="4" r="2.5" />
    <circle cx="5" cy="10" r="2.5" />
    <circle cx="15" cy="16" r="2.5" />
    <path d="M7.2 11.3l5.6 3.4M12.8 5.3L7.2 8.7" />
  </svg>
);

const WorkflowsIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="14" height="14" rx="2" />
    <path d="M3 8h14M8 17V8" />
  </svg>
);

const POSIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="14" height="10" rx="2" />
    <path d="M7 17h6M10 13v4" />
    <path d="M6 7h8M6 10h4" />
  </svg>
);

const PromotionsIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10 3l1.8 3.6L16 7.3l-3 2.9.7 4.1L10 12.4l-3.7 1.9.7-4.1L4 7.3l4.2-.7z" />
  </svg>
);

const WarrantyIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10 2l6 2.5v5c0 4-6 8-6 8s-6-4-6-8v-5L10 2z" />
    <path d="M7 10l2 2 4-4" />
  </svg>
);

const FastCommerceIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 3L3 11h6l-1 6 8-8h-6l1-6z" />
  </svg>
);

const ERPIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="6" width="16" height="11" rx="2" />
    <path d="M13 17V5a1.5 1.5 0 00-1.5-1.5h-3A1.5 1.5 0 007 5v12" />
    <path d="M2 10h16" />
  </svg>
);

const ConnectionsIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="6" cy="6" r="3" />
    <circle cx="14" cy="14" r="3" />
    <path d="M8.5 8.5l3 3" />
    <circle cx="14" cy="6" r="2" />
    <circle cx="6" cy="14" r="2" />
  </svg>
);

const iconMap: Record<string, React.FC> = {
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
  pos: POSIcon,
  promotions: PromotionsIcon,
  warranty: WarrantyIcon,
  fastCommerce: FastCommerceIcon,
  erp: ERPIcon,
  connections: ConnectionsIcon,
};

const allSections: { title: string; items: { id: string; label: string }[] }[] = [
  {
    title: 'General',
    items: [
      { id: 'dashboard', label: 'Dashboard' },
      { id: 'orders', label: 'Orders' },
      { id: 'pos', label: 'Point of Sale' },
    ],
  },
  {
    title: 'Operations',
    items: [
      { id: 'products', label: 'Products' },
      { id: 'inventory', label: 'Inventory' },
      { id: 'customers', label: 'Customers' },
      { id: 'fastCommerce', label: 'FastCommerce' },
    ],
  },
  {
    title: 'Fulfilment',
    items: [
      { id: 'warehouse', label: 'Warehouse' },
      { id: 'logistics', label: 'Logistics' },
      { id: 'returns', label: 'Returns' },
      { id: 'warranty', label: 'Warranty' },
    ],
  },
  {
    title: 'Commerce',
    items: [
      { id: 'vendors', label: 'Vendors' },
      { id: 'marketplace', label: 'Marketplace' },
      { id: 'connections', label: 'App Connections' },
      { id: 'b2b', label: 'B2B Portal' },
      { id: 'engagement', label: 'Engagement' },
      { id: 'promotions', label: 'Promotions' },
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
    title: 'Support',
    items: [{ id: 'tickets', label: 'Tickets' }],
  },
  {
    title: 'Admin',
    items: [
      { id: 'users', label: 'Team & Roles' },
      { id: 'settings', label: 'Settings' },
      { id: 'erp', label: 'ERP Integration' },
    ],
  },
];

export default function Sidebar({ currentView, onNavigate, isOpen, onOverlayClick, onToggleDemo, demoOpen }: SidebarProps) {
  const { user, logout } = useAuth();
  const userRole = user?.role as UserRole | undefined;

  const [badgeCounts, setBadgeCounts] = useState({ orders: 0, inventory: 0 });

  useEffect(() => {
    const fetchBadgeCounts = async () => {
      try {
        const ordersRes = await api.orders.list({ params: { status: 'PENDING', page_size: 1 } });
        const inventoryRes = await api.inventory.list({ params: { low_stock: 1, page_size: 1 } });
        setBadgeCounts({
          orders: ordersRes.count || 0,
          inventory: inventoryRes.count || 0,
        });
      } catch {
        /* silently fail */
      }
    };
    fetchBadgeCounts();
    const interval = setInterval(fetchBadgeCounts, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  const filteredSections = allSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => canViewSidebarItem(userRole, item.id)),
    }))
    .filter((section) => section.items.length > 0);

  const fullName = user ? `${user.first_name} ${user.last_name}`.trim() : 'User';
  const initials = fullName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
  const roleLabel = user?.role?.replace(/_/g, ' ') || 'Owner';

  return (
    <>
      {isOpen && (
        <div
          className="nx-sidebar-overlay"
          onClick={onOverlayClick}
          aria-hidden="true"
        />
      )}
      <aside className={`nx-sidebar${isOpen ? ' mobile-open' : ''}`}>
      {/* Brand */}
      <div className="nx-sidebar-brand">
        <div className="nx-brand-mark">N</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
          <div className="nx-brand-name">Nexus OMS</div>
          <div className="nx-brand-sub">Platform v2.0</div>
        </div>
      </div>

      {/* Navigation */}
      <nav
        className="scrollbar-hide"
        style={{
          flex: 1,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        {filteredSections.map((section) => (
          <div key={section.title} className="nx-nav-section">
            <div className="nx-nav-label">{section.title}</div>
            {section.items.map((item) => {
              const isActive = currentView === item.id;
              const Icon = iconMap[item.id];
              const showOrdersBadge = item.id === 'orders' && badgeCounts.orders > 0;
              const showInventoryBadge = item.id === 'inventory' && badgeCounts.inventory > 0;
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className={`nx-nav-item${isActive ? ' active' : ''}`}
                  type="button"
                >
                  {Icon && <Icon />}
                  <span style={{ flex: 1 }}>{item.label}</span>
                  {showOrdersBadge && (
                    <span
                      className="nx-nav-badge"
                      style={{ background: 'var(--red-light)', color: 'var(--red-dark)' }}
                    >
                      {badgeCounts.orders > 99 ? '99+' : badgeCounts.orders}
                    </span>
                  )}
                  {showInventoryBadge && (
                    <span className="nx-nav-badge">
                      {badgeCounts.inventory > 99 ? '99+' : badgeCounts.inventory}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Demo Wizard Toggle */}
      {onToggleDemo && (
        <button
          onClick={onToggleDemo}
          title="User Guide"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            width: '100%',
            padding: '9px 14px',
            border: 'none',
            borderRadius: 8,
            cursor: 'pointer',
            background: demoOpen ? 'var(--purple)' : 'transparent',
            color: demoOpen ? '#fff' : 'var(--text-muted)',
            fontSize: 12.5,
            fontWeight: 500,
            marginBottom: 4,
            transition: 'background 0.15s, color 0.15s',
          }}
          onMouseEnter={e => {
            if (!demoOpen) {
              (e.currentTarget as HTMLButtonElement).style.background = '#f0ecf8';
              (e.currentTarget as HTMLButtonElement).style.color = 'var(--purple)';
            }
          }}
          onMouseLeave={e => {
            if (!demoOpen) {
              (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
              (e.currentTarget as HTMLButtonElement).style.color = 'var(--text-muted)';
            }
          }}
        >
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="10" cy="10" r="8" />
            <path d="M10 14v-4M10 7v.5" strokeWidth="2" />
          </svg>
          User Guide
          <span
            style={{
              marginLeft: 'auto',
              fontSize: 10,
              fontWeight: 600,
              background: demoOpen ? 'rgba(255,255,255,0.25)' : 'var(--purple)',
              color: '#fff',
              borderRadius: 4,
              padding: '1px 5px',
            }}
          >
            TOUR
          </span>
        </button>
      )}

      {/* Footer / User */}
      <div className="nx-sidebar-footer" style={{ cursor: 'default' }}>
        <div
          style={{
            width: '32px',
            height: '32px',
            borderRadius: '50%',
            background: 'var(--grad-sun-veggie)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            fontSize: '11px',
            fontWeight: 700,
            flexShrink: 0,
          }}
        >
          {initials}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: '12.5px',
              fontWeight: 600,
              color: 'var(--text-primary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {fullName}
          </div>
          <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', textTransform: 'capitalize' }}>
            {roleLabel}
          </div>
        </div>
        <button
          type="button"
          aria-label="Sign out"
          title="Sign out"
          onClick={() => {
            if (window.confirm('Sign out of Nexus OMS?')) logout();
          }}
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--text-muted)',
            display: 'flex',
            alignItems: 'center',
            padding: '4px',
            borderRadius: '6px',
            flexShrink: 0,
          }}
          onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.color = 'var(--red-dark)'; }}
          onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.color = 'var(--text-muted)'; }}
        >
          <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M13 5l5 5-5 5M18 10H7M10 3H4a1 1 0 00-1 1v12a1 1 0 001 1h6" />
          </svg>
        </button>
      </div>
      </aside>
    </>
  );
}
