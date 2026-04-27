import { AuthProvider } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { ModuleProvider } from './contexts/ModuleContext';
import { OnboardingProvider } from './contexts/OnboardingContext';
import { BrowserRouter } from 'react-router-dom';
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
            <BrowserRouter>
              <AppShell />
              {/* Compliance surfaces — render globally; internally gate on auth/route */}
              <ToSReacceptModal />
              <CookieBanner />
            </BrowserRouter>
          </OnboardingProvider>
        </ModuleProvider>
      </ToastProvider>
    </AuthProvider>
  );
}

export default App;
