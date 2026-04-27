import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';

if (import.meta.env.VITE_USE_MOCK === 'true') {
  const { setupMocks } = await import('./services/setupMocks');
  setupMocks();
  // Pre-populate auth so the app starts logged in
  localStorage.setItem('nexus_access_token', 'mock-access-token-admin');
  localStorage.setItem('nexus_refresh_token', 'mock-refresh-token-admin');
  localStorage.setItem('nx_onboarding_complete', '1');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
