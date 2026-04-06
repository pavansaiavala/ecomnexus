import { useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { ModuleProvider } from './contexts/ModuleContext';
import AppLayout from './components/layout/AppLayout';
import LoginScreen from './components/pages/LoginScreen';
import Dashboard from './components/pages/Dashboard';
import Orders from './components/pages/Orders';
import Products from './components/pages/Products';
import Inventory from './components/pages/Inventory';
import Customers from './components/pages/Customers';
import Logistics from './components/pages/Logistics';
import Returns from './components/pages/Returns';
import Finance from './components/pages/Finance';
import TicketIntelligence from './components/pages/TicketIntelligence';
import Reports from './components/pages/Reports';
import Settings from './components/pages/Settings';
import UserManagement from './components/pages/UserManagement';
import Warehouse from './components/pages/Warehouse';
import Vendors from './components/pages/Vendors';
import Promotions from './components/pages/Promotions';
import Storefront from './components/pages/Storefront';
import Integrations from './components/pages/Integrations';
import CMS from './components/pages/CMS';
import AutomationHub from './components/pages/AutomationHub';
import AIChat from './components/pages/AIChat';
import Account from './components/pages/Account';
import TrackingPage from './components/pages/TrackingPage';
import Onboarding from './components/pages/Onboarding';
import Marketplace from './components/pages/Marketplace';
import { Loader2 } from 'lucide-react';

const viewComponents: Record<string, React.ComponentType> = {
  dashboard: Dashboard,
  orders: Orders,
  products: Products,
  inventory: Inventory,
  customers: Customers,
  logistics: Logistics,
  returns: Returns,
  finance: Finance,
  tickets: TicketIntelligence,
  reports: Reports,
  settings: Settings,
  users: UserManagement,
  warehouse: Warehouse,
  vendors: Vendors,
  promotions: Promotions,
  storefront: Storefront,
  integrations: Integrations,
  cms: CMS,
  automation: AutomationHub,
  zeron: AIChat,
  account: Account,
  tracking: TrackingPage,
  onboarding: Onboarding,
  marketplace: Marketplace,
};

function AuthenticatedApp() {
  const { user, loading } = useAuth();
  const [currentView, setCurrentView] = useState('dashboard');

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary-600" />
          <p className="text-sm text-slate-500">Loading Nexus...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  const ViewComponent = viewComponents[currentView] ?? Dashboard;

  return (
    <AppLayout currentView={currentView} onNavigate={setCurrentView}>
      <ViewComponent />
    </AppLayout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <ModuleProvider>
          <AuthenticatedApp />
        </ModuleProvider>
      </ToastProvider>
    </AuthProvider>
  );
}
