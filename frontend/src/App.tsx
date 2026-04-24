import { AuthProvider } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { ModuleProvider } from './contexts/ModuleContext';
import { OnboardingProvider } from './contexts/OnboardingContext';
import AppShell from './layouts/AppShell';
import CookieBanner from './components/compliance/CookieBanner';
import ToSReacceptModal from './components/compliance/ToSReacceptModal';
import './styles/theme.css';

function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <ModuleProvider>
          <OnboardingProvider>
            <AppShell />
            {/* Compliance surfaces — render globally; internally gate on auth/route */}
            <ToSReacceptModal />
            <CookieBanner />
          </OnboardingProvider>
        </ModuleProvider>
      </ToastProvider>
    </AuthProvider>
  );
}

export default App;
