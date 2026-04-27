import { useState } from 'react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

export default function PasswordChange({
  onClose, onChanged,
}: { onClose: () => void; onChanged: () => void }) {
  const { success, error: showError } = useToast();
  const [current, setCurrent] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (newPwd !== confirm) { showError('New passwords do not match'); return; }
    if (newPwd.length < 8) { showError('Password must be at least 8 characters'); return; }
    setSaving(true);
    try {
      await api.auth.changePassword(current, newPwd);
      success('Password changed');
      onChanged();
    } catch (err: any) {
      showError(err?.response?.data?.error?.message ?? 'Current password incorrect');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 59 }} onClick={onClose} />
      <div style={{
        position: 'fixed', top: '60px', left: '50%', transform: 'translateX(-50%)',
        width: '420px', background: 'var(--bg)', borderRadius: '12px', zIndex: 60,
        padding: '24px', boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
      }}>
        <h2 style={{ fontSize: '17px', fontWeight: 700, marginBottom: '16px' }}>Change Password</h2>
        
        <input type="password" placeholder="Current password"
          value={current} onChange={(e) => setCurrent(e.target.value)}
          style={pwdStyle()} />
        <input type="password" placeholder="New password (min 8 chars)"
          value={newPwd} onChange={(e) => setNewPwd(e.target.value)}
          style={pwdStyle()} />
        <input type="password" placeholder="Confirm new password"
          value={confirm} onChange={(e) => setConfirm(e.target.value)}
          style={pwdStyle()} />
        
        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '8px' }}>
          <button onClick={onClose}
            style={{ padding: '10px 16px', background: 'var(--bg)', border: '1px solid var(--cream3)',
              borderRadius: '6px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>Cancel</button>
          <button onClick={submit} disabled={saving}
            style={{ padding: '10px 18px', background: 'var(--accent)', color: '#fff',
              border: 'none', borderRadius: '6px', fontSize: '13px', fontWeight: 600,
              cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.6 : 1 }}
          >{saving ? 'Saving...' : 'Change Password'}</button>
        </div>
      </div>
    </>
  );
}

const pwdStyle = () => ({
  width: '100%', padding: '10px 12px',
  border: '1px solid var(--cream3)', borderRadius: '6px',
  fontSize: '13px', fontFamily: 'var(--font)', outline: 'none',
  marginBottom: '10px',
});
