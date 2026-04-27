import { useState, useEffect } from 'react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

export default function MFAEnrollModal({
  onClose, onEnrolled,
}: {
  onClose: () => void;
  onEnrolled: () => void;
}) {
  const { success, error: showError } = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [qrCodeUrl, setQrCodeUrl] = useState('');
  const [secret, setSecret] = useState('');
  const [otp, setOtp] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (step === 1) {
      api.auth.setupMfa().then((res: any) => {
        setQrCodeUrl(res.qr_code_data_url);
        setSecret(res.secret);
      }).catch(() => {
        showError('Failed to generate QR code');
        onClose();
      });
    }
  }, [step]);

  const verify = async () => {
    if (otp.length !== 6) {
      showError('Enter the 6-digit code');
      return;
    }
    setLoading(true);
    try {
      const res = await api.auth.enrollMfa(otp);
      setBackupCodes(res.backup_codes);
      setStep(3);
    } catch (err: any) {
      showError(err?.response?.data?.error?.message ?? 'Invalid code. Check your authenticator and try again.');
    } finally {
      setLoading(false);
    }
  };

  const finish = () => {
    success('Two-factor authentication enabled');
    onEnrolled();
  };

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 59 }} onClick={onClose} />
      <div style={{
        position: 'fixed', top: '60px', left: '50%', transform: 'translateX(-50%)',
        width: '500px', maxWidth: 'calc(100vw - 40px)',
        background: 'var(--bg)', borderRadius: '12px', zIndex: 60,
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)', overflow: 'hidden',
      }}>
        {/* Header */}
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--cream3)' }}>
          <h2 style={{ fontSize: '17px', fontWeight: 700 }}>
            {step === 1 && 'Enable Two-Factor Authentication'}
            {step === 2 && 'Verify Your App'}
            {step === 3 && 'Save Your Backup Codes'}
          </h2>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
            Step {step} of 3
          </p>
        </div>

        {/* Step 1: QR Code */}
        {step === 1 && (
          <div style={{ padding: '24px', textAlign: 'center' }}>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
              Open your authenticator app (Google Authenticator, Authy, 1Password) and scan this QR code:
            </p>
            {qrCodeUrl ? (
              <img src={qrCodeUrl} alt="MFA QR Code" style={{
                width: '200px', height: '200px',
                border: '1px solid var(--cream3)', borderRadius: '8px',
                padding: '12px', background: 'var(--bg)',
                margin: '0 auto 16px',
              }} />
            ) : (
              <div style={{ width: '200px', height: '200px', background: 'var(--cream2)',
                margin: '0 auto 16px', borderRadius: '8px', display: 'flex',
                alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
                Generating...
              </div>
            )}
            
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
              Can&apos;t scan? Enter this code manually:
            </p>
            <code style={{
              display: 'inline-block', padding: '8px 14px',
              background: 'var(--cream2)', borderRadius: '6px',
              fontFamily: 'var(--mono)', fontSize: '13px',
              letterSpacing: '0.1em', wordBreak: 'break-all',
            }}>{secret}</code>
            
            <div style={{ marginTop: '24px', display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button onClick={onClose} style={secondaryBtn()}>Cancel</button>
              <button onClick={() => setStep(2)} disabled={!qrCodeUrl} style={primaryBtn()}>
                I&apos;ve scanned it →
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Verify OTP */}
        {step === 2 && (
          <div style={{ padding: '24px' }}>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
              Enter the 6-digit code from your authenticator app to confirm:
            </p>
            <input
              type="text"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              maxLength={6}
              autoFocus
              style={{
                width: '100%', padding: '14px',
                border: '1px solid var(--cream3)', borderRadius: '8px',
                fontSize: '24px', fontFamily: 'var(--mono)',
                letterSpacing: '0.3em', textAlign: 'center',
                outline: 'none',
              }}
            />
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '8px', textAlign: 'center' }}>
              Code refreshes every 30 seconds
            </p>

            <div style={{ marginTop: '24px', display: 'flex', gap: '8px', justifyContent: 'space-between' }}>
              <button onClick={() => setStep(1)} style={secondaryBtn()}>← Back</button>
              <button onClick={verify} disabled={otp.length !== 6 || loading} style={primaryBtn()}>
                {loading ? 'Verifying...' : 'Verify & Enable'}
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Backup Codes */}
        {step === 3 && (
          <div style={{ padding: '24px' }}>
            <div style={{
              padding: '12px 14px', marginBottom: '16px',
              background: 'rgba(245,158,11,0.08)',
              border: '1px solid rgba(245,158,11,0.25)',
              borderRadius: '8px',
              fontSize: '12px', color: '#92400e',
            }}>
              ⚠️ <strong>Save these codes now.</strong> Each can be used once if you lose access to your authenticator.
              They will not be shown again.
            </div>

            <div style={{
              background: 'var(--cream2)', borderRadius: '8px', padding: '16px',
              display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px',
              fontFamily: 'var(--mono)', fontSize: '14px', fontWeight: 600,
              marginBottom: '16px',
            }}>
              {backupCodes.map(code => (
                <div key={code} style={{
                  padding: '8px', background: 'var(--bg)', borderRadius: '4px',
                  textAlign: 'center', letterSpacing: '0.05em',
                }}>{code}</div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '6px', marginBottom: '16px' }}>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(backupCodes.join('\n'));
                  success('Backup codes copied');
                }}
                style={{ ...secondaryBtn(), flex: 1 }}
              >📋 Copy All</button>
              <button
                onClick={() => {
                  const blob = new Blob([`Nexus MFA Backup Codes\n\n${backupCodes.join('\n')}\n\nGenerated ${new Date().toISOString()}`], { type: 'text/plain' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'nexus-backup-codes.txt';
                  a.click();
                }}
                style={{ ...secondaryBtn(), flex: 1 }}
              >💾 Download</button>
            </div>

            <button onClick={finish} style={{ ...primaryBtn(), width: '100%' }}>
              I&apos;ve saved my codes — Finish
            </button>
          </div>
        )}
      </div>
    </>
  );
}

const primaryBtn = () => ({
  padding: '10px 18px', background: 'var(--purple)', color: '#fff',
  border: 'none', borderRadius: '6px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
});
const secondaryBtn = () => ({
  padding: '10px 16px', background: 'var(--bg)', color: 'var(--text-primary)',
  border: '1px solid var(--cream3)', borderRadius: '6px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
});
