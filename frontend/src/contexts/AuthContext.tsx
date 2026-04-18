import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import type { User } from '../types';
import api from '../services/api';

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
  }, []);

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
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
