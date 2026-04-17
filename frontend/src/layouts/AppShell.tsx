import { useState, useEffect, Component, type ReactNode, type ErrorInfo } from 'react';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import Dashboard from '../pages/Dashboard';
import Orders from '../pages/orders/Orders';
import Products from '../pages/products/Products';
import Customers from '../pages/customers/Customers';
import Inventory from '../pages/Inventory';
import Finance from '../pages/finance/Finance';
import Logistics from '../pages/logistics/Logistics';
import Returns from '../pages/returns/Returns';
import Settings from '../pages/settings/Settings';
import Users from '../pages/users/Users';
import Vendors from '../pages/vendors/Vendors';
import Reports from '../pages/reports/Reports';
import Zeron from '../pages/zeron/Zeron';
import LoginScreen from '../pages/LoginScreen';
import { useAuth } from '../contexts/AuthContext';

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
  reports: { title: 'Reports', subtitle: 'Analytics and business intelligence' },
  users: { title: 'Team & Roles', subtitle: 'User management and permissions' },
  settings: { title: 'Settings', subtitle: 'Platform configuration' },
  vendors: { title: 'Vendors', subtitle: 'Vendor management and payouts' },
};

const viewComponents: Record<string, React.ComponentType> = {
  dashboard: Dashboard,
  orders: Orders,
  products: Products,
  customers: Customers,
  inventory: Inventory,
  warehouse: () => <Placeholder title="Warehouse" message="Warehouse module coming in next release" />,
  logistics: Logistics,
  returns: Returns,
  finance: Finance,
  zeron: Zeron,
  reports: Reports,
  users: Users,
  vendors: Vendors,
  settings: Settings,
};

function Placeholder({ title, message }: { title: string; message: string }) {
  return (
    <div className="animate-fade-in">
      <div 
        style={{
          background: 'var(--card-bg)',
          border: '1px solid var(--card-border)',
          borderRadius: 'var(--radius)',
          boxShadow: 'var(--shadow)',
          padding: '60px 40px',
          textAlign: 'center'
        }}
      >
        <div 
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '16px',
            background: 'var(--cream-2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 20px'
          }}
        >
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '28px', height: '28px', color: 'var(--text-muted)' }}>
            <rect x="3" y="3" width="14" height="14" rx="2"/>
            <path d="M7 7h6M7 11h4"/>
          </svg>
        </div>
        <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px' }}>{title}</h2>
        <p style={{ fontSize: '14px', color: 'var(--text-muted)' }}>{message}</p>
      </div>
    </div>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('App error:', error, info); }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[var(--cream)] p-8">
          <div className="max-w-md text-center">
            <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-8 h-8 text-red-500">
                <circle cx="10" cy="10" r="8"/><path d="M10 6v4M10 14h.01"/>
              </svg>
            </div>
            <h1 className="text-2xl font-bold text-[var(--text-primary)] mb-2">Something went wrong</h1>
            <p className="text-sm text-[var(--text-muted)] mb-4 font-mono break-all">{this.state.error.message}</p>
            <button 
              onClick={() => { this.setState({ error: null }); window.location.reload(); }}
              className="bg-[var(--orange)] text-white px-6 py-2.5 rounded-lg font-semibold hover:bg-[var(--orange-hover)] transition-colors"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppShellContent() {
  const { user, loading } = useAuth();
  const [currentView, setCurrentView] = useState('dashboard');
  const [searchQuery, setSearchQuery] = useState('');

  // Listen for navigation events from child components
  useEffect(() => {
    const handleNavigate = (e: CustomEvent<{ view: string; search?: string }>) => {
      const { view, search } = e.detail;
      setCurrentView(view);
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
        style={{ minHeight: '100vh', background: 'var(--cream)' }}
      >
        <div className="flex flex-col items-center gap-3">
          <div 
            className="border-2 border-[var(--orange)] border-t-transparent rounded-full animate-spin"
            style={{ width: '32px', height: '32px' }}
          />
          <p style={{ fontSize: '14px', color: 'var(--text-muted)' }}>Loading Nexus...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  const ViewComponent = viewComponents[currentView] || Dashboard;
  const pageInfo = pageTitles[currentView] || { title: 'Dashboard' };

  return (
    <div className="flex" style={{ minHeight: '100vh', background: 'var(--cream)' }}>
      <Sidebar currentView={currentView} onNavigate={setCurrentView} />
      <div className="flex flex-col" style={{ flex: 1, minWidth: 0 }}>
        <TopBar title={pageInfo.title} subtitle={pageInfo.subtitle} />
        <main style={{ flex: 1, overflow: 'auto', padding: '24px' }}>
          {currentView === 'orders' ? <Orders initialSearch={searchQuery} /> : <ViewComponent />}
        </main>
      </div>
    </div>
  );
}

export default function AppShell() {
  return (
    <ErrorBoundary>
      <AppShellContent />
    </ErrorBoundary>
  );
}
