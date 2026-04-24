import React, { useState, useEffect, Suspense } from 'react';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import { PageLoader } from '../components/ui/PageLoader';
import { SectionErrorFallback } from '../components/ErrorBoundary';
import { useAuth } from '../contexts/AuthContext';
import AiRail, { loadRailCollapsed, saveRailCollapsed } from '../components/ai/AiRail';
import { usePermission } from '../hooks/usePermission';
import { ShieldOff } from 'lucide-react';
import OnboardingWizard from '../components/onboarding/OnboardingWizard';
import OnboardingFlow from '../components/onboarding/OnboardingFlow';
import api from '../services/api';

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
  LazyReports,
} from '../routes/lazyRoutes';

const pageTitles: Record<string, { title: string; subtitle?: string }> = {
  dashboard: { title: 'Dashboard', subtitle: 'Real-time operations overview' },
  orders: { title: 'Orders', subtitle: 'Manage and track all orders' },
  products: { title: 'Products', subtitle: 'Catalog and inventory management' },
  customers: { title: 'Customers', subtitle: 'Customer directory and insights' },
  inventory: { title: 'Inventory', subtitle: 'Stock levels and warehouse management' },
  warehouse: { title: 'Warehouse', subtitle: 'Pick, pack, and ship operations' },
  logistics: { title: 'Logistics', subtitle: 'Shipping and carrier management' },
  reports: { title: 'Reports & Analytics', subtitle: 'Sales, inventory, operations insights' },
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
  reports: LazyReports,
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
  const [railCollapsed, setRailCollapsed] = useState(() => loadRailCollapsed());
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showLegacyWizard, setShowLegacyWizard] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { canView } = usePermission();

  const toggleRail = () => {
    setRailCollapsed(prev => {
      const next = !prev;
      saveRailCollapsed(next);
      return next;
    });
  };

  useEffect(() => {
    const handleNavigate = (e: CustomEvent<{ view: string; search?: string }>) => {
      const { view, search } = e.detail;
      setCurrentView(view);
      setViewError(null);
      if (search) {
        setSearchQuery(search);
      }
    };
    window.addEventListener('navigate', handleNavigate as EventListener);
    return () => window.removeEventListener('navigate', handleNavigate as EventListener);
  }, []);

  useEffect(() => {
    if (!user) return;
    // Fast path: already marked complete in localStorage
    if (localStorage.getItem('nx_onboarding_complete') === '1') return;
    // Check onboarding_complete from user object first, then fallback to API
    if ((user as any)?.onboarding_complete === false) {
      setShowOnboarding(true);
      return;
    }
    api.settings.getSettings('core')
      .then((res: any) => {
        const value = res?.value ?? res?.results?.[0]?.value ?? null;
        if (value?.onboarding_complete === true) {
          localStorage.setItem('nx_onboarding_complete', '1');
        } else {
          // Show onboarding for all other cases: null value, missing field, explicit false
          setShowOnboarding(true);
        }
      })
      .catch(() => {
        // API unavailable — show onboarding so new users can set up
        setShowOnboarding(true);
      });
  }, [user]);

  if (loading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: 'var(--bg)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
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
    <div className={`nx-shell ${railCollapsed ? 'with-rail-collapsed' : 'with-rail'}`}>
      <Sidebar
        currentView={currentView}
        onNavigate={(view) => { setCurrentView(view); setSidebarOpen(false); }}
        isOpen={sidebarOpen}
        onOverlayClick={() => setSidebarOpen(false)}
      />
      <div className="nx-main">
        <TopBar title={pageInfo.title} subtitle={pageInfo.subtitle} onMenuClick={() => setSidebarOpen(true)} />
        <main className="nx-content">
          {viewError ? (
            <SectionErrorFallback
              error={viewError}
              onRetry={() => setViewError(null)}
            />
          ) : !canView(currentView) ? (
            <div style={{ padding: '60px', textAlign: 'center' }}>
              <ShieldOff size={48} style={{ color: 'var(--text-muted)', margin: '0 auto 16px', display: 'block' }} />
              <div style={{ fontSize: '18px', fontWeight: 700, marginBottom: 8 }}>Access Restricted</div>
              <div style={{ fontSize: '14px', color: 'var(--text-secondary)', marginBottom: 20 }}>
                Your role does not have access to this module.
              </div>
              <button className="nx-btn nx-btn-primary" onClick={() => setCurrentView('dashboard')}>
                Back to Dashboard
              </button>
            </div>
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
      <AiRail
        currentView={currentView}
        collapsed={railCollapsed}
        onToggle={toggleRail}
      />
      {showOnboarding && (
        showLegacyWizard
          ? <OnboardingWizard onComplete={() => setShowOnboarding(false)} />
          : (
            <OnboardingFlow
              onComplete={() => setShowOnboarding(false)}
              onManualSetup={() => setShowLegacyWizard(true)}
            />
          )
      )}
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
      return null;
    }
    return this.props.children;
  }
}

export default function AppShell() {
  return <AppShellContent />;
}
