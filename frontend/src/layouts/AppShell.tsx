import React, { useState, useEffect, Suspense } from 'react';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import { PageLoader } from '../components/ui/PageLoader';
import { SectionErrorFallback } from '../components/ErrorBoundary';
import { useAuth } from '../contexts/AuthContext';
import ZeronDrawer from '../components/zeron/ZeronDrawer';

// Lazy load all page components
import {
  LazyDashboard,
  LazyOrders,
  LazyProducts,
  LazyCustomers,
  LazyInventory,
  LazyFinance,
  LazyReturns,
  LazySettings,
  LazyUsers,
  LazyVendors,
  LazyZeron,
  LazyMarketplace,
  LazyB2B,
  LazyEngagement,
  LazyTickets,
  LazyWarehouse,
  LazyLogistics,
  LazyFlows,
  LazyWorkflows,
  LazyLogin,
} from '../routes/lazyRoutes';

const pageTitles: Record<string, { title: string; subtitle?: string }> = {
  dashboard: { title: 'Dashboard', subtitle: 'Real-time operations overview' },
  orders: { title: 'Orders', subtitle: 'Manage and track all orders' },
  products: { title: 'Products', subtitle: 'Catalog and inventory management' },
  customers: { title: 'Customers', subtitle: 'Customer directory and insights' },
  inventory: { title: 'Inventory', subtitle: 'Stock levels and warehouse management' },
  warehouse: { title: 'Warehouse', subtitle: 'Pick, pack, and ship operations' },
  logistics: { title: 'Logistics', subtitle: 'Shipping and carrier management' },
  returns: { title: 'Returns', subtitle: 'Return and refund processing' },
  finance: { title: 'Finance', subtitle: 'Revenue, invoices, and settlements' },
  zeron: { title: 'Zeron AI', subtitle: 'AI-powered insights and automation' },
  users: { title: 'Team & Roles', subtitle: 'User management and permissions' },
  settings: { title: 'Settings', subtitle: 'Platform configuration' },
  vendors: { title: 'Vendors', subtitle: 'Vendor management and purchase orders' },
  marketplace: { title: 'Marketplace', subtitle: 'Channel health, SKU mapping, and P&L' },
  b2b: { title: 'B2B Portal', subtitle: 'Accounts, quotes, and approvals' },
  engagement: { title: 'Engagement', subtitle: 'Loyalty, campaigns, and automation' },
  tickets: { title: 'Ticket Intelligence', subtitle: 'Support tickets and AI resolutions' },
  flows: { title: 'Order Flows', subtitle: 'Visual order lifecycle designer' },
  workflows: { title: 'Workflow Rules', subtitle: 'Automate actions with event-driven rules' },
};

const viewComponents: Record<string, React.ComponentType<any>> = {
  dashboard: LazyDashboard,
  orders: LazyOrders,
  products: LazyProducts,
  customers: LazyCustomers,
  inventory: LazyInventory,
  warehouse: LazyWarehouse,
  returns: LazyReturns,
  finance: LazyFinance,
  zeron: LazyZeron,
  users: LazyUsers,
  vendors: LazyVendors,
  settings: LazySettings,
  marketplace: LazyMarketplace,
  b2b: LazyB2B,
  engagement: LazyEngagement,
  tickets: LazyTickets,
  logistics: LazyLogistics,
  flows: LazyFlows,
  workflows: LazyWorkflows,
};

function AppShellContent() {
  const { user, loading } = useAuth();
  const [currentView, setCurrentView] = useState('dashboard');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewError, setViewError] = useState<Error | null>(null);

  useEffect(() => {
    const handleNavigate = (e: CustomEvent<{ view: string; search?: string }>) => {
      const { view, search } = e.detail;
      setCurrentView(view);
      setViewError(null); // Clear error on navigation
      if (search) {
        setSearchQuery(search);
      }
    };
    window.addEventListener('navigate', handleNavigate as EventListener);
    return () => window.removeEventListener('navigate', handleNavigate as EventListener);
  }, []);

  if (loading) {
    return (
      <div
        className="flex items-center justify-center"
        style={{ minHeight: '100vh', background: 'var(--bg)' }}
      >
        <PageLoader text="Loading Nexus..." />
      </div>
    );
  }

  if (!user) {
    return (
      <Suspense fallback={<PageLoader fullScreen text="Loading..." />}>
        <LazyLogin />
      </Suspense>
    );
  }

  const ViewComponent = viewComponents[currentView] || LazyDashboard;
  const pageInfo = pageTitles[currentView] || { title: 'Dashboard' };

  return (
    <div className="flex" style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      <Sidebar currentView={currentView} onNavigate={setCurrentView} />
      <div className="main-wrapper" style={{ flex: 1, minWidth: 0, display: 'flex' }}>
        <div className="main" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'auto' }}>
          <TopBar title={pageInfo.title} subtitle={pageInfo.subtitle} />
          <main className="content" style={{ flex: 1, padding: '28px 28px 40px' }}>
            {viewError ? (
              <SectionErrorFallback
                error={viewError}
                onRetry={() => setViewError(null)}
              />
            ) : (
              <Suspense fallback={<PageLoader text={`Loading ${pageInfo.title}...`} />}>
                <ViewComponentErrorBoundary onError={setViewError}>
                  {currentView === 'orders' ? (
                    <LazyOrders initialSearch={searchQuery} />
                  ) : (
                    <ViewComponent />
                  )}
                </ViewComponentErrorBoundary>
              </Suspense>
            )}
          </main>
        </div>
        
        {/* Right Panel */}
        <aside 
          className="right-panel"
          style={{
            width: 'var(--right-panel-width)',
            minWidth: 'var(--right-panel-width)',
            borderLeft: '1px solid var(--border)',
            background: 'var(--bg)',
            padding: '24px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '32px',
            overflowY: 'auto',
            height: '100vh',
            position: 'sticky',
            top: 0,
          }}
        >
          {/* Recent Documents */}
          <div>
            <div className="panel-section-title">Recent Documents</div>
            <div className="doc-list">
              {[
                { name: 'Summer Campaign', time: 'Updated 2 minutes ago', color: '#7c3aed' },
                { name: 'Inspiration Notes', time: 'Updated 3 hours ago', color: '#3b82f6' },
                { name: 'Campaign Moodboard', time: 'Updated 5 hours ago', color: '#22c55e' },
                { name: 'Circular Inspiration', time: 'Updated 8 hours ago', color: '#f59e0b' },
                { name: 'Luxury Campaign Steps', time: 'Updated 8 hours ago', color: '#ef4444' },
              ].map((doc, i) => (
                <div key={i} className="doc-item">
                  <div 
                    className="doc-thumb" 
                    style={{ 
                      background: doc.color + '15',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <svg 
                      width="16" 
                      height="16" 
                      viewBox="0 0 24 24" 
                      fill="none" 
                      stroke={doc.color}
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                      <polyline points="14 2 14 8 20 8"/>
                    </svg>
                  </div>
                  <div className="doc-info">
                    <div className="doc-name">{doc.name}</div>
                    <div className="doc-time">{doc.time}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Team Mates */}
          <div>
            <div className="panel-section-title">Team Mates</div>
            <div className="team-list">
              {[
                { name: 'Sarah Adams', role: 'Product Manager', status: 'online' },
                { name: 'Michael Chen', role: 'Marketing Manager', status: 'online' },
                { name: 'Robert Ford', role: 'CRM Manager', status: 'away' },
                { name: 'Emma Wilson', role: 'Designer', status: 'offline' },
                { name: 'James Lee', role: 'Developer', status: 'online' },
              ].map((member, i) => (
                <div key={i} className="team-item">
                  <div className="team-avatar-wrap">
                    <img 
                      src={`https://ui-avatars.com/api/?name=${encodeURIComponent(member.name)}&background=random&color=fff&size=64`}
                      alt="" 
                      className="team-avatar"
                    />
                    <div className={`team-status-dot status-${member.status}`} />
                  </div>
                  <div className="team-info">
                    <div className="team-name">{member.name}</div>
                    <div className="team-role">{member.role}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
      <ZeronDrawer initialContext={{ page: currentView }} />
    </div>
  );
}

// Simple error boundary wrapper for view components
class ViewComponentErrorBoundary extends React.Component<
  { children: React.ReactNode; onError: (error: Error) => void },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; onError: (error: Error) => void }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    this.props.onError(error);
  }

  render() {
    if (this.state.hasError) {
      return null; // Error is handled by parent
    }
    return this.props.children;
  }
}

export default function AppShell() {
  return <AppShellContent />;
}
