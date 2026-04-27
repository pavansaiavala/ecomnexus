import { useState, useEffect } from 'react';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import MFAEnrollModal from '../../components/security/MFAEnrollModal';
import SessionsList from '../../components/security/SessionsList';
import IPAllowlist from '../../components/security/IPAllowlist';
import PasswordChange from '../../components/security/PasswordChange';
import SecurityAlerts from '../../components/security/SecurityAlerts';

// FeatureGate stub — checks if user has a specific feature
function FeatureGate({ feature, children }: { feature: string; children: React.ReactNode }) {
  const { user } = useAuth() as { user: { plan?: string; features?: string[] } | null };
  const hasFeature = user?.features?.includes(feature) || user?.plan === 'ENTERPRISE';
  if (!hasFeature) return null;
  return <>{children}</>;
}

export default function SecurityTab() {
  const { user } = useAuth() as { user: { password_changed_at?: string } | null };
  const { success, error: showError } = useToast();
  const [mfaStatus, setMfaStatus] = useState<{ enabled: boolean; backup_codes_remaining: number } | null>(null);
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [showPasswordChange, setShowPasswordChange] = useState(false);

  useEffect(() => {
    api.auth.getMfaStatus().then((res: any) => setMfaStatus(res)).catch(() => {
      setMfaStatus({ enabled: false, backup_codes_remaining: 0 });
    });
  }, []);

  const disableMfa = async () => {
    const password = prompt('Enter your current password to disable MFA:');
    if (!password) return;
    try {
      await api.auth.disableMfa(password);
      success('MFA disabled');
      setMfaStatus({ enabled: false, backup_codes_remaining: 0 });
    } catch (err: any) {
      showError(err?.response?.data?.error?.message ?? 'Failed to disable MFA');
    }
  };

  const regenerateBackupCodes = async () => {
    if (!confirm('Regenerate backup codes? Your existing codes will be invalidated.')) return;
    try {
      const res = await api.auth.regenerateBackupCodes() as { backup_codes: string[] };
      // Show codes in modal
      alert('New backup codes:\n\n' + res.backup_codes.join('\n') + '\n\nSave these securely. They will not be shown again.');
    } catch {
      showError('Failed to regenerate codes');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Security Alerts — visible at top */}
      <SecurityAlerts />

      {/* MFA Section */}
      <div style={cardStyle()}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--cream3)' }}>
          <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '4px' }}>
            Two-Factor Authentication
          </h3>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            Add a second step to your login with a TOTP app like Google Authenticator or Authy.
          </p>
        </div>
        
        <div style={{ padding: '20px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <span style={{
                padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 700,
                background: mfaStatus?.enabled ? 'rgba(34,197,94,0.1)' : 'rgba(245,158,11,0.1)',
                color: mfaStatus?.enabled ? '#15803d' : '#b45309',
              }}>
                {mfaStatus?.enabled ? '✓ ENABLED' : 'NOT ENABLED'}
              </span>
            </div>
            {mfaStatus?.enabled && (
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {mfaStatus.backup_codes_remaining} backup codes remaining
              </p>
            )}
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            {!mfaStatus?.enabled ? (
              <button onClick={() => setShowEnrollModal(true)} style={primaryBtn()}>
                Enable 2FA
              </button>
            ) : (
              <>
                <button onClick={regenerateBackupCodes} style={secondaryBtn()}>
                  Regenerate Backup Codes
                </button>
                <button onClick={disableMfa} style={{ ...secondaryBtn(), color: 'var(--red)', borderColor: 'var(--red)' }}>
                  Disable 2FA
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Active Sessions */}
      <div style={cardStyle()}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--cream3)' }}>
          <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '4px' }}>Active Sessions</h3>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            Devices currently signed in to your account.
          </p>
        </div>
        <SessionsList />
      </div>

      {/* Password */}
      <div style={cardStyle()}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--cream3)' }}>
          <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '4px' }}>Password</h3>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            {user?.password_changed_at
              ? `Last changed ${new Date(user.password_changed_at).toLocaleDateString('en-IN')}`
              : 'Password change history unavailable'}
          </p>
        </div>
        <div style={{ padding: '20px 24px' }}>
          <button onClick={() => setShowPasswordChange(true)} style={primaryBtn()}>
            Change Password
          </button>
        </div>
      </div>

      {/* IP Allowlist — ENTERPRISE only */}
      <FeatureGate feature="ip_allowlist">
        <div style={cardStyle()}>
          <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--cream3)' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '4px' }}>
              IP Allowlist
            </h3>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              Restrict access to specific IP addresses. When enabled, logins from unlisted IPs will be blocked.
            </p>
          </div>
          <IPAllowlist />
        </div>
      </FeatureGate>

      {showEnrollModal && (
        <MFAEnrollModal
          onClose={() => setShowEnrollModal(false)}
          onEnrolled={() => {
            setShowEnrollModal(false);
            api.auth.getMfaStatus().then((res: any) => setMfaStatus(res));
          }}
        />
      )}
      
      {showPasswordChange && (
        <PasswordChange onClose={() => setShowPasswordChange(false)} onChanged={() => setShowPasswordChange(false)} />
      )}
    </div>
  );
}

const cardStyle = () => ({
  background: 'var(--card-bg)',
  border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)',
  boxShadow: 'var(--shadow)',
  overflow: 'hidden',
});
const primaryBtn = () => ({
  padding: '8px 16px', background: 'var(--accent)', color: '#fff',
  border: 'none', borderRadius: '6px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
});
const secondaryBtn = () => ({
  padding: '8px 16px', background: 'var(--bg)', color: 'var(--text-primary)',
  border: '1px solid var(--cream3)', borderRadius: '6px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
});
