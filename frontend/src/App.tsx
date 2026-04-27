import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { ModuleProvider } from './contexts/ModuleContext';
import AppShell from './layouts/AppShell';
import CookieBanner from './components/compliance/CookieBanner';
import ToSReacceptModal from './components/compliance/ToSReacceptModal';
import './styles/theme.css';

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <ModuleProvider>
            <AppShell />
            {/* Compliance surfaces — render globally; internally gate on auth/route */}
            <ToSReacceptModal />
            <CookieBanner />
          </ModuleProvider>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
