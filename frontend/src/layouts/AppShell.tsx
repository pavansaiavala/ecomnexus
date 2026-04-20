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
  LazyPromotions,
  LazyPOS,
  LazyWarranty,
  LazyFastCommerce,
  LazyERP,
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
  promotions: { title: 'Promotions', subtitle: 'Coupons and discount codes' },
  pos: { title: 'Point of Sale', subtitle: 'In-store sales and sessions' },
  warranty: { title: 'Warranty', subtitle: 'Product warranties and claims' },
  fastCommerce: { title: 'Fast Commerce', subtitle: 'Quick commerce and delivery slots' },
  erp: { title: 'ERP Integration', subtitle: 'Sync logs and field mappings' },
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
  promotions: LazyPromotions,
  pos: LazyPOS,
  warranty: LazyWarranty,
  fastCommerce: LazyFastCommerce,
  erp: LazyERP,
};

function AppShellContent() {
  const { user, loading } = useAuth();
  const [currentView, setCurrentView] = useState('dashboard');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewError, setViewError] = useState<Error | null>(null);
  const [rightPanelOpen, setRightPanelOpen] = useState(false);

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
        
        {/* Right Panel - Collapsible */}
        <aside 
          className="right-panel"
          style={{
            width: rightPanelOpen ? 'var(--right-panel-width)' : '0',
            minWidth: rightPanelOpen ? 'var(--right-panel-width)' : '0',
            borderLeft: rightPanelOpen ? '1px solid var(--border)' : 'none',
            background: 'var(--bg)',
            padding: rightPanelOpen ? '24px 20px' : '0',
            display: 'flex',
            flexDirection: 'column',
            gap: '32px',
            overflowY: 'auto',
            overflowX: 'hidden',
            height: '100vh',
            position: 'sticky',
            top: 0,
            transition: 'all 0.3s ease',
          }}
        >
          {rightPanelOpen && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div className="panel-section-title" style={{ marginBottom: 0 }}>Quick Actions</div>
                <button
                  onClick={() => setRightPanelOpen(false)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    padding: '4px',
                    color: 'var(--text-muted)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  title="Close panel"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M18 6L6 18M6 6l12 12"/>
                  </svg>
                </button>
              </div>
              <div style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '40px 0' }}>
                Quick actions and notifications will appear here
              </div>
            </>
          )}
        </aside>
        
        {/* Toggle button for right panel */}
        {!rightPanelOpen && (
          <button
            onClick={() => setRightPanelOpen(true)}
            style={{
              position: 'fixed',
              right: '20px',
              top: '80px',
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-secondary)',
              boxShadow: 'var(--shadow)',
              zIndex: 100,
            }}
            title="Open quick actions"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 18l-6-6 6-6"/>
            </svg>
          </button>
        )}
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
