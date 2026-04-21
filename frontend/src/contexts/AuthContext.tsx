import { createContext, useContext, useEffect, useState, useCallback, useRef, type ReactNode } from 'react';
import type { User } from '../types';
import api from '../services/api';

const INACTIVITY_MS = 30 * 60 * 1000; // 30 minutes

interface AuthState {
  user: User | null;
  loading: boolean;
  error: string | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<{ mfaRequired: boolean; challengeToken?: string }>;
  logout: () => void;
  refreshToken: () => Promise<void>;
  verifyMfa: (challengeToken: string, otp: string) => Promise<void>;
  hasFeature: (feature: string) => boolean;
  hasRole: (role: string) => boolean;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showExpiredModal, setShowExpiredModal] = useState(false);
  const inactivityTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchUser = useCallback(async () => {
    try {
      const me = await api.auth.getMe() as { user: User };
      setUser(me.user);
      setError(null);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('nexus_access_token');
    if (token) {
      fetchUser().finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, [fetchUser]);

  const login = useCallback(async (email: string, password: string) => {
    setError(null);
    setLoading(true);
    try {
      const res = await api.auth.login(email, password) as { challenge_token?: string; access?: string };
      
      // MFA required
      if (res.challenge_token) {
        return { mfaRequired: true, challengeToken: res.challenge_token };
      }
      
      // Login complete
      await fetchUser();
      return { mfaRequired: false };
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { detail?: string; error?: { message?: string } } } })?.response?.data?.error?.message ||
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        'Login failed. Please check your credentials.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [fetchUser]);

  const verifyMfa = useCallback(async (challengeToken: string, otp: string) => {
    setLoading(true);
    try {
      const res = await api.auth.verifyMfaChallenge(challengeToken, otp) as { access_token?: string; refresh_token?: string };
      if (res.access_token) {
        localStorage.setItem('nexus_access_token', res.access_token);
        if (res.refresh_token) {
          localStorage.setItem('nexus_refresh_token', res.refresh_token);
        }
      }
      await fetchUser();
    } finally {
      setLoading(false);
    }
  }, [fetchUser]);

  const logout = useCallback(() => {
    api.auth.logout();
    setUser(null);
    setError(null);
    if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
  }, []);

  const resetTimer = useCallback(() => {
    if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
    inactivityTimer.current = setTimeout(() => {
      setShowExpiredModal(true);
      logout();
    }, INACTIVITY_MS);
  }, [logout]);

  // Inactivity logout: register events only when logged in
  useEffect(() => {
    if (!user) return;
    const events = ['click', 'keypress', 'mousemove', 'scroll', 'touchstart'];
    events.forEach(e => window.addEventListener(e, resetTimer, { passive: true }));
    resetTimer();
    return () => {
      events.forEach(e => window.removeEventListener(e, resetTimer));
      if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
    };
  }, [user, resetTimer]);

  // Listen for forced logout from api.ts refresh failure
  useEffect(() => {
    const handleAuthLogout = () => logout();
    window.addEventListener('auth:logout', handleAuthLogout);
    return () => window.removeEventListener('auth:logout', handleAuthLogout);
  }, [logout]);

  const refreshToken = useCallback(async () => {
    try {
      await api.auth.refreshToken();
      await fetchUser();
    } catch {
      logout();
    }
  }, [fetchUser, logout]);

  const hasFeature = useCallback((feature: string) => {
    const u = user as { features?: string[]; plan?: string } | null;
    if (!u) return false;
    if (u.plan === 'ENTERPRISE') return true;
    return u.features?.includes(feature) ?? false;
  }, [user]);

  const hasRole = useCallback((role: string) => {
    const u = user as { role?: string; is_superuser?: boolean } | null;
    if (!u) return false;
    if (u.is_superuser) return true;
    return u.role === role;
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        error,
        isAuthenticated: !!user,
        login,
        logout,
        refreshToken,
        verifyMfa,
        hasFeature,
        hasRole,
      }}
    >
      {children}

      {/* Session Expired Modal */}
      {showExpiredModal && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 9999,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <div style={{
            background: 'var(--bg, #fff)', borderRadius: '14px', padding: '36px 32px',
            boxShadow: '0 20px 60px rgba(0,0,0,0.25)', maxWidth: '380px', width: '90%',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px', textAlign: 'center',
          }}>
            <div style={{
              width: '52px', height: '52px', borderRadius: '50%',
              background: 'rgba(124,58,237,0.12)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--purple, #7c3aed)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 700, margin: '0 0 8px', color: 'var(--text-primary, #111)' }}>
                Session Expired
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary, #666)', margin: 0, lineHeight: 1.5 }}>
                You were logged out due to 30 minutes of inactivity. Please log in again to continue.
              </p>
            </div>
            <button
              onClick={() => setShowExpiredModal(false)}
              style={{
                padding: '10px 28px', background: 'var(--purple, #7c3aed)', color: '#fff',
                border: 'none', borderRadius: '8px', fontSize: '14px', fontWeight: 600,
                cursor: 'pointer', marginTop: '4px',
              }}
            >
              Log In Again
            </button>
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
