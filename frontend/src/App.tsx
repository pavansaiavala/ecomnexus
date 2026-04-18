import { AuthProvider } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { ModuleProvider } from './contexts/ModuleContext';
import AppShell from './layouts/AppShell';
import './styles/theme.css';

function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <ModuleProvider>
          <AppShell />
        </ModuleProvider>
      </ToastProvider>
    </AuthProvider>
  );
}

export default App;
