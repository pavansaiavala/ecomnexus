import { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';

export default function MFAChallenge({
  challengeToken, onSuccess, onCancel,
}: {
  challengeToken: string;
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const { verifyMfa } = useAuth();
  const { error: showError } = useToast();
  const [otp, setOtp] = useState('');
  const [useBackup, setUseBackup] = useState(false);
  const [loading, setLoading] = useState(false);

  const verify = async () => {
    if (!useBackup && otp.length !== 6) { showError('Enter 6-digit code'); return; }
    if (useBackup && otp.length < 6) { showError('Enter your backup code'); return; }
    setLoading(true);
    try {
      // verifyMfa calls api.auth.verifyMfaChallenge, stores tokens, and calls fetchUser
      await verifyMfa(challengeToken, otp);
      onSuccess();
    } catch (err: any) {
      showError(err?.response?.data?.error?.message ?? 'Invalid code. Try again.');
      setOtp('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh', background: 'var(--cream)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <div style={{
        background: 'var(--bg)', borderRadius: '16px',
        padding: '40px', width: '400px', maxWidth: 'calc(100vw - 40px)',
        boxShadow: '0 20px 60px rgba(0,0,0,0.15)',
      }}>
        <div style={{ fontSize: '48px', textAlign: 'center', marginBottom: '16px' }}>🔒</div>
        <h2 style={{ fontSize: '20px', fontWeight: 700, textAlign: 'center', marginBottom: '8px' }}>
          Two-Factor Authentication
        </h2>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', textAlign: 'center', marginBottom: '24px' }}>
          {useBackup
            ? 'Enter a backup code from your saved list'
            : 'Enter the 6-digit code from your authenticator app'}
        </p>

        <input
          type="text"
          value={otp}
          onChange={(e) => {
            const v = useBackup 
              ? e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
              : e.target.value.replace(/\D/g, '').slice(0, 6);
            setOtp(v);
          }}
          onKeyDown={(e) => e.key === 'Enter' && verify()}
          placeholder={useBackup ? 'XXXXXXXX' : '000000'}
          maxLength={useBackup ? 8 : 6}
          autoFocus
          style={{
            width: '100%', padding: '14px',
            border: '1px solid var(--cream3)', borderRadius: '8px',
            fontSize: '22px', fontFamily: 'var(--mono)',
            letterSpacing: '0.3em', textAlign: 'center',
            outline: 'none', marginBottom: '16px',
          }}
        />

        <button
          onClick={verify}
          disabled={loading || (useBackup ? otp.length !== 8 : otp.length !== 6)}
          style={{
            width: '100%', padding: '12px',
            background: 'var(--purple)', color: '#fff',
            border: 'none', borderRadius: '8px',
            fontSize: '14px', fontWeight: 600,
            cursor: loading ? 'not-allowed' : 'pointer',
            opacity: loading ? 0.6 : 1,
          }}
        >{loading ? 'Verifying...' : 'Verify'}</button>

        <div style={{ textAlign: 'center', marginTop: '16px' }}>
          <button
            onClick={() => { setUseBackup(!useBackup); setOtp(''); }}
            style={{ background: 'none', border: 'none', color: 'var(--purple)',
              fontSize: '12px', textDecoration: 'underline', cursor: 'pointer' }}
          >
            {useBackup ? 'Use authenticator app instead' : 'Use a backup code instead'}
          </button>
        </div>

        <div style={{ textAlign: 'center', marginTop: '8px' }}>
          <button
            onClick={onCancel}
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)',
              fontSize: '12px', cursor: 'pointer' }}
          >Cancel sign-in</button>
        </div>
      </div>
    </div>
  );
}
