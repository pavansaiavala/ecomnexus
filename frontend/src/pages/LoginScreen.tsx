import { useState, type FormEvent } from 'react';
import { useAuth } from '../contexts/AuthContext';
import MFAChallenge from '../components/auth/MFAChallenge';
import ForgotPasswordModal from '../components/auth/ForgotPasswordModal';

export default function LoginScreen() {
  const { login, error: authError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState('');
  const [mfaChallenge, setMfaChallenge] = useState<string | null>(null);
  const [showForgotPassword, setShowForgotPassword] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email || !password) {
      setLocalError('Please enter both email and password.');
      return;
    }
    setLocalError('');
    setLoading(true);
    try {
      const result = await login(email, password);
      if (result.mfaRequired && result.challengeToken) {
        setMfaChallenge(result.challengeToken);
      }
    } catch {
      // error is set in AuthContext
    } finally {
      setLoading(false);
    }
  }

  // MFA challenge screen — replaces the login form
  // verifyMfa (in AuthContext) stores tokens + calls fetchUser; user state updates
  // automatically, so onSuccess is a no-op here.
  if (mfaChallenge) {
    return (
      <MFAChallenge
        challengeToken={mfaChallenge}
        onSuccess={() => {}}
        onCancel={() => setMfaChallenge(null)}
      />
    );
  }

  const displayError = localError || authError;

  return (
    <div className="flex" style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      {/* Left Side - Branding */}
      <div 
        className="hidden lg:flex flex-col relative overflow-hidden"
        style={{ flex: 1, padding: '48px' }}
      >
        <div style={{ position: 'relative', zIndex: 10 }}>
          <div className="flex items-center gap-3" style={{ marginBottom: '32px' }}>
            <div 
              className="flex items-center justify-center"
              style={{ 
                width: '40px', 
                height: '40px', 
                background: 'var(--purple)', 
                borderRadius: '8px' 
              }}
            >
              <svg viewBox="0 0 20 20" style={{ width: '24px', height: '24px', fill: 'white' }}>
                <path d="M10 2L3 7v11h14V7L10 2zm0 2.5l5 3.5v8H5V8l5-3.5z"/>
              </svg>
            </div>
            <div>
              <h1 style={{ fontSize: '20px', fontWeight: 700, color: 'white' }}>Nexus OMS</h1>
              <p style={{ fontSize: '11px', color: 'rgba(255,255,255,0.4)' }}>Platform v2.0</p>
            </div>
          </div>
          <h2 style={{ fontSize: '40px', fontWeight: 700, color: 'white', lineHeight: 1.2, marginBottom: '16px' }}>
            Unified Commerce<br />
            <span style={{ color: 'var(--purple)' }}>Operations Platform</span>
          </h2>
          <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: '18px', maxWidth: '400px' }}>
            Streamline orders, inventory, logistics, and customer engagement from a single dashboard.
          </p>
        </div>
        
        <div className="flex items-center gap-8" style={{ marginTop: 'auto', color: 'rgba(255,255,255,0.3)', fontSize: '14px' }}>
          <div className="flex items-center gap-2">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '20px', height: '20px' }}>
              <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/>
            </svg>
            Multi-tenant
          </div>
          <div className="flex items-center gap-2">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '20px', height: '20px' }}>
              <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/>
            </svg>
            AI-Powered
          </div>
          <div className="flex items-center gap-2">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '20px', height: '20px' }}>
              <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/>
            </svg>
            Real-time
          </div>
        </div>

        {/* Decorative gradient */}
        <div 
          style={{ 
            position: 'absolute',
            bottom: 0,
            right: 0,
            width: '600px',
            height: '600px',
            borderRadius: '50%',
            opacity: 0.2,
            background: 'radial-gradient(circle, rgba(124,58,237,0.4) 0%, transparent 70%)',
            pointerEvents: 'none'
          }} 
        />
      </div>

      {/* Right Side - Login Form */}
      <div className="flex items-center justify-center" style={{ flex: 1, padding: '32px' }}>
        <div style={{ width: '100%', maxWidth: '400px' }}>
          <div className="text-center lg:hidden" style={{ marginBottom: '32px' }}>
            <div 
              className="inline-flex items-center justify-center"
              style={{ 
                width: '56px', 
                height: '56px', 
                borderRadius: '12px', 
                background: 'var(--purple)', 
                marginBottom: '16px' 
              }}
            >
              <span style={{ color: 'white', fontSize: '24px', fontWeight: 700 }}>N</span>
            </div>
            <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'white' }}>Nexus OMS</h1>
          </div>

          <div 
            style={{
              background: 'white',
              borderRadius: '16px',
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
              padding: '32px'
            }}
          >
            <div style={{ marginBottom: '24px' }}>
              <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)' }}>Welcome back</h2>
              <p style={{ fontSize: '14px', color: 'var(--text-muted)', marginTop: '4px' }}>Sign in to your account</p>
            </div>

            {displayError && (
              <div 
                style={{
                  background: 'var(--red-light)',
                  border: '1px solid var(--red)',
                  color: 'var(--red-dark)',
                  fontSize: '14px',
                  borderRadius: '8px',
                  padding: '12px 16px',
                  marginBottom: '20px'
                }}
              >
                {displayError}
              </div>
            )}

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label 
                  style={{ 
                    display: 'block', 
                    fontSize: '12px', 
                    fontWeight: 600, 
                    color: 'var(--text-secondary)', 
                    marginBottom: '6px' 
                  }}
                >
                  Email address
                </label>
                <div style={{ position: 'relative' }}>
                  <svg 
                    viewBox="0 0 20 20" 
                    fill="none" 
                    stroke="currentColor" 
                    strokeWidth="1.5" 
                    style={{ 
                      position: 'absolute',
                      left: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: '16px', 
                      height: '16px', 
                      color: 'var(--text-muted)' 
                    }}
                  >
                    <rect x="3" y="5" width="14" height="10" rx="2"/>
                    <path d="M3 7l7 5 7-5"/>
                  </svg>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    style={{
                      width: '100%',
                      padding: '10px 16px 10px 40px',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-secondary)',
                      fontSize: '14px',
                      color: 'var(--text-primary)',
                      outline: 'none',
                      transition: 'all 0.15s'
                    }}
                    onFocus={(e) => {
                      e.target.style.borderColor = 'var(--purple)';
                      e.target.style.boxShadow = '0 0 0 3px var(--purple-light)';
                    }}
                    onBlur={(e) => {
                      e.target.style.borderColor = 'var(--border)';
                      e.target.style.boxShadow = 'none';
                    }}
                  />
                </div>
              </div>

              <div>
                <label 
                  style={{ 
                    display: 'block', 
                    fontSize: '12px', 
                    fontWeight: 600, 
                    color: 'var(--text-secondary)', 
                    marginBottom: '6px' 
                  }}
                >
                  Password
                </label>
                <div style={{ position: 'relative' }}>
                  <svg 
                    viewBox="0 0 20 20" 
                    fill="none" 
                    stroke="currentColor" 
                    strokeWidth="1.5" 
                    style={{ 
                      position: 'absolute',
                      left: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: '16px', 
                      height: '16px', 
                      color: 'var(--text-muted)' 
                    }}
                  >
                    <rect x="3" y="9" width="14" height="8" rx="2"/>
                    <path d="M7 9V6a3 3 0 016 0v3"/>
                  </svg>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    style={{
                      width: '100%',
                      padding: '10px 16px 10px 40px',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-secondary)',
                      fontSize: '14px',
                      color: 'var(--text-primary)',
                      outline: 'none',
                      transition: 'all 0.15s'
                    }}
                    onFocus={(e) => {
                      e.target.style.borderColor = 'var(--purple)';
                      e.target.style.boxShadow = '0 0 0 3px var(--purple-light)';
                    }}
                    onBlur={(e) => {
                      e.target.style.borderColor = 'var(--border)';
                      e.target.style.boxShadow = 'none';
                    }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between" style={{ fontSize: '13px' }}>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input 
                    type="checkbox" 
                    style={{ 
                      width: '16px', 
                      height: '16px', 
                      borderRadius: '4px',
                      border: '1px solid var(--border)',
                      accentColor: 'var(--purple)'
                    }} 
                  />
                  <span style={{ color: 'var(--text-secondary)' }}>Remember me</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgotPassword(true)}
                  style={{ background: 'none', border: 'none', color: 'var(--purple)', cursor: 'pointer', fontSize: '13px', padding: 0 }}
                >Forgot password?</button>
              </div>

              <button
                type="submit"
                disabled={loading}
                style={{
                  width: '100%',
                  background: 'var(--purple)',
                  color: 'white',
                  fontWeight: 600,
                  padding: '12px',
                  borderRadius: '8px',
                  border: 'none',
                  fontSize: '15px',
                  cursor: loading ? 'not-allowed' : 'pointer',
                  opacity: loading ? 0.7 : 1,
                  transition: 'all 0.15s'
                }}
                onMouseEnter={(e) => {
                  if (!loading) e.currentTarget.style.background = 'var(--purple-dark)';
                }}
                onMouseLeave={(e) => {
                  if (!loading) e.currentTarget.style.background = 'var(--purple)';
                }}
              >
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <svg className="animate-spin" viewBox="0 0 24 24" fill="none" style={{ width: '16px', height: '16px' }}>
                      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" style={{ opacity: 0.25 }} />
                      <path fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" style={{ opacity: 0.75 }} />
                    </svg>
                    Signing in...
                  </span>
                ) : (
                  'Sign in'
                )}
              </button>
            </form>

            {import.meta.env.DEV && (
            <div style={{ marginTop: '24px', paddingTop: '24px', borderTop: '1px solid var(--border)' }}>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', marginBottom: '12px' }}>Demo Credentials</p>
              <div className="grid grid-cols-2 gap-3" style={{ fontSize: '12px' }}>
                <div
                  style={{
                    background: 'var(--bg-secondary)',
                    borderRadius: '8px',
                    padding: '10px'
                  }}
                >
                  <span style={{ color: 'var(--text-muted)' }}>Email:</span>
                  <span style={{ marginLeft: '4px', fontFamily: 'var(--mono)', color: 'var(--text-primary)' }}>admin@nexus.test</span>
                </div>
                <div
                  style={{
                    background: 'var(--bg-secondary)',
                    borderRadius: '8px',
                    padding: '10px'
                  }}
                >
                  <span style={{ color: 'var(--text-muted)' }}>Password:</span>
                  <span style={{ marginLeft: '4px', fontFamily: 'var(--mono)', color: 'var(--text-primary)' }}>admin123</span>
                </div>
              </div>
            </div>
            )}
          </div>

          <p style={{ textAlign: 'center', color: 'rgba(255,255,255,0.3)', fontSize: '12px', marginTop: '24px' }}>
            Nexus OMS — Unified Commerce Platform
          </p>
        </div>
      </div>

      {showForgotPassword && (
        <ForgotPasswordModal onClose={() => setShowForgotPassword(false)} />
      )}
    </div>
  );
}
