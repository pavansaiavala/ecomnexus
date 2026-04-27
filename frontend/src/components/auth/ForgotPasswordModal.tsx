import { useState } from 'react';
import api from '../../services/api';

export default function ForgotPasswordModal({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    try {
      await api.auth.requestPasswordReset(email);
      setSubmitted(true);
    } catch {
      // Even on error, show same message (don't reveal if email exists)
      setSubmitted(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 59 }} onClick={onClose} />
      <div style={{
        position: 'fixed', top: '80px', left: '50%', transform: 'translateX(-50%)',
        width: '400px', background: 'var(--bg)', borderRadius: '12px', zIndex: 60,
        padding: '32px', boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
      }}>
        {!submitted ? (
          <>
            <h2 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px' }}>Reset Password</h2>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              Enter your email and we&apos;ll send you a reset link.
            </p>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com" autoFocus
              style={{ width: '100%', padding: '10px 12px',
                border: '1px solid var(--cream3)', borderRadius: '6px',
                fontSize: '14px', outline: 'none', marginBottom: '14px' }} />
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={onClose} style={{ flex: 1, padding: '10px', background: 'var(--bg)',
                border: '1px solid var(--cream3)', borderRadius: '6px', fontWeight: 600, cursor: 'pointer' }}>Cancel</button>
              <button onClick={submit} disabled={!email || loading}
                style={{ flex: 1, padding: '10px', background: 'var(--purple)', color: '#fff',
                  border: 'none', borderRadius: '6px', fontWeight: 600,
                  cursor: (!email || loading) ? 'not-allowed' : 'pointer',
                  opacity: (!email || loading) ? 0.6 : 1 }}
              >{loading ? 'Sending...' : 'Send Reset Link'}</button>
            </div>
          </>
        ) : (
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '40px', marginBottom: '12px' }}>📧</div>
            <h2 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px' }}>Check Your Email</h2>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: '20px' }}>
              If an account exists for <strong>{email}</strong>, you&apos;ll receive a password reset link shortly.
              The link will expire in 30 minutes.
            </p>
            <button onClick={onClose}
              style={{ padding: '10px 24px', background: 'var(--purple)', color: '#fff',
                border: 'none', borderRadius: '6px', fontWeight: 600, cursor: 'pointer' }}
            >Close</button>
          </div>
        )}
      </div>
    </>
  );
}
