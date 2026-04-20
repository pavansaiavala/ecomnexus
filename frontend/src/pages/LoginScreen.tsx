import { useState, type FormEvent } from 'react';
import { useAuth } from '../contexts/AuthContext';
import MFAChallenge from '../components/auth/MFAChallenge';
import ForgotPasswordModal from '../components/auth/ForgotPasswordModal';

export default function LoginScreen() {
  const { login, error: authError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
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
    <div className="nx-login">
      {/* Left: Hero */}
      <div className="nx-login-hero">
        <div style={{ position: 'relative', zIndex: 2 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '48px' }}>
            <div
              className="nx-brand-mark"
              style={{ width: '40px', height: '40px', borderRadius: '12px', fontSize: '16px' }}
            >
              N
            </div>
            <div>
              <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.3px' }}>
                Nexus OMS
              </div>
              <div
                style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                }}
              >
                Platform v2.0
              </div>
            </div>
          </div>

          <h1
            style={{
              fontSize: '38px',
              fontWeight: 800,
              letterSpacing: '-1.2px',
              lineHeight: 1.1,
              color: 'var(--text-primary)',
              marginBottom: '18px',
              maxWidth: '460px',
            }}
          >
            Unified commerce{' '}
            <span
              style={{
                background: 'linear-gradient(135deg, var(--purple), var(--blue))',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}
            >
              operations, simplified.
            </span>
          </h1>

          <p
            style={{
              fontSize: '15px',
              lineHeight: 1.6,
              color: 'var(--text-secondary)',
              maxWidth: '440px',
              marginBottom: '36px',
            }}
          >
            Orchestrate orders, inventory, logistics, finance, and customer engagement across every channel — from a
            single calm dashboard.
          </p>

          {/* Feature highlights */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', maxWidth: '440px' }}>
            {[
              { title: 'Multi-tenant and multi-channel', sub: 'Amazon, Shopify, Flipkart, Meesho, D2C — in sync.' },
              { title: 'Zeron AI co-pilot', sub: 'Forecast demand, flag risk, automate resolutions.' },
              { title: 'Real-time SLA & dispatch', sub: 'Instant visibility from cart to courier.' },
            ].map((f) => (
              <div
                key={f.title}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '12px',
                  padding: '12px 14px',
                  background: 'rgba(255, 255, 255, 0.55)',
                  border: '1px solid var(--border-light)',
                  borderRadius: 'var(--radius-sm)',
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
                }}
              >
                <div
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '8px',
                    background: 'var(--purple-light)',
                    color: 'var(--purple-dark)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" style={{ width: '14px', height: '14px' }}>
                    <path d="M5 10l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>{f.title}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>{f.sub}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div
          style={{
            position: 'relative',
            zIndex: 2,
            fontSize: '11.5px',
            color: 'var(--text-muted)',
            display: 'flex',
            gap: '18px',
          }}
        >
          <span>© {new Date().getFullYear()} Nexus OMS</span>
          <span>·</span>
          <span>Secure SSO</span>
          <span>·</span>
          <span>SOC 2 ready</span>
        </div>
      </div>

      {/* Right: Form */}
      <div className="nx-login-form">
        <div className="nx-login-form-inner">
          <div style={{ marginBottom: '28px' }}>
            <h2
              style={{
                fontSize: '26px',
                fontWeight: 800,
                letterSpacing: '-0.6px',
                color: 'var(--text-primary)',
                marginBottom: '6px',
              }}
            >
              Welcome back
            </h2>
            <p style={{ fontSize: '13.5px', color: 'var(--text-muted)' }}>
              Sign in to continue to your Nexus workspace.
            </p>
          </div>

          {displayError && (
            <div
              role="alert"
              style={{
                background: 'var(--red-soft)',
                border: '1px solid var(--red-light)',
                color: 'var(--red-dark)',
                fontSize: '13px',
                borderRadius: 'var(--radius-sm)',
                padding: '10px 14px',
                marginBottom: '18px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
              }}
            >
              <svg
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                style={{ width: '16px', height: '16px', flexShrink: 0, marginTop: '1px' }}
              >
                <circle cx="10" cy="10" r="8" />
                <path d="M10 6v4M10 14h.01" strokeLinecap="round" />
              </svg>
              <span>{displayError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label htmlFor="nx-email" className="nx-label">
                Email address
              </label>
              <input
                id="nx-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="nx-input"
              />
            </div>

            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  justifyContent: 'space-between',
                  marginBottom: '6px',
                }}
              >
                <label htmlFor="nx-password" className="nx-label" style={{ marginBottom: 0 }}>
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgotPassword(true)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--purple)',
                    cursor: 'pointer',
                    fontSize: '12px',
                    fontWeight: 600,
                    padding: 0,
                    fontFamily: 'var(--font)',
                  }}
                >
                  Forgot password?
                </button>
              </div>
              <input
                id="nx-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="nx-input"
              />
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '13px',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                userSelect: 'none',
                marginTop: '2px',
              }}
            >
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                style={{
                  width: '15px',
                  height: '15px',
                  borderRadius: '4px',
                  accentColor: 'var(--purple)',
                  cursor: 'pointer',
                }}
              />
              Remember me for 30 days
            </label>

            <button
              type="submit"
              disabled={loading}
              className="nx-btn nx-btn-primary nx-btn-block nx-btn-lg"
              style={{
                marginTop: '6px',
                cursor: loading ? 'not-allowed' : 'pointer',
                opacity: loading ? 0.75 : 1,
              }}
            >
              {loading ? (
                <>
                  <svg
                    className="animate-spin"
                    viewBox="0 0 20 20"
                    fill="none"
                    style={{ width: '15px', height: '15px' }}
                  >
                    <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="3" style={{ opacity: 0.25 }} />
                    <path fill="currentColor" d="M2 10a8 8 0 018-8v3a5 5 0 00-5 5H2z" />
                  </svg>
                  Signing in…
                </>
              ) : (
                <>
                  Sign in
                  <svg
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    style={{ width: '14px', height: '14px' }}
                  >
                    <path d="M4 10h12M11 5l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </>
              )}
            </button>
          </form>

          {import.meta.env.DEV && (
            <div
              style={{
                marginTop: '24px',
                paddingTop: '20px',
                borderTop: '1px solid var(--border-light)',
              }}
            >
              <p
                style={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: 'var(--text-muted)',
                  textAlign: 'center',
                  marginBottom: '10px',
                }}
              >
                Demo Credentials
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '12px' }}>
                <div
                  style={{
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-light)',
                    borderRadius: 'var(--radius-xs)',
                    padding: '8px 10px',
                  }}
                >
                  <div style={{ color: 'var(--text-muted)', fontSize: '10.5px' }}>Email</div>
                  <div style={{ fontFamily: 'var(--mono)', color: 'var(--text-primary)', fontSize: '12px' }}>
                    admin@nexus.test
                  </div>
                </div>
                <div
                  style={{
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-light)',
                    borderRadius: 'var(--radius-xs)',
                    padding: '8px 10px',
                  }}
                >
                  <div style={{ color: 'var(--text-muted)', fontSize: '10.5px' }}>Password</div>
                  <div style={{ fontFamily: 'var(--mono)', color: 'var(--text-primary)', fontSize: '12px' }}>
                    admin123
                  </div>
                </div>
              </div>
            </div>
          )}

          <p
            style={{
              textAlign: 'center',
              color: 'var(--text-muted)',
              fontSize: '11.5px',
              marginTop: '24px',
            }}
          >
            By signing in you agree to our Terms and Privacy Policy.
          </p>
        </div>
      </div>

      {showForgotPassword && <ForgotPasswordModal onClose={() => setShowForgotPassword(false)} />}
    </div>
  );
}
