import { useState, useEffect } from 'react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import { formatRelativeDate } from '../../lib/utils';

interface Session {
  id: string;
  device_info: string;
  ip_address: string;
  location: string;
  created_at: string;
  last_active_at: string;
  is_current: boolean;
}

export default function SessionsList() {
  const { success, error: showError } = useToast();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api.users.listSessions().then((data: any) => {
      setSessions(data.results ?? data ?? []);
      setLoading(false);
    });
  };

  useEffect(() => { load(); }, []);

  const revoke = async (id: string) => {
    if (!confirm('Sign out this device?')) return;
    try {
      await api.users.revokeSession(id);
      success('Session revoked');
      load();
    } catch {
      showError('Failed to revoke');
    }
  };

  const revokeAllOthers = async () => {
    if (!confirm('Sign out of all other devices? Only your current session will remain.')) return;
    try {
      await api.users.revokeAllOtherSessions();
      success('All other sessions revoked');
      load();
    } catch {
      showError('Failed to revoke sessions');
    }
  };

  if (loading) return <div style={{ padding: '24px', color: 'var(--text-muted)' }}>Loading...</div>;

  return (
    <div>
      {sessions.map(s => (
        <div key={s.id} style={{
          padding: '14px 24px',
          borderBottom: '1px solid rgba(0,0,0,0.04)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '2px' }}>
              <span style={{ fontSize: '13px', fontWeight: 600 }}>{s.device_info}</span>
              {s.is_current && (
                <span style={{
                  padding: '2px 6px', borderRadius: '4px',
                  background: 'rgba(34,197,94,0.1)', color: '#15803d',
                  fontSize: '10px', fontWeight: 700,
                }}>THIS DEVICE</span>
              )}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {s.location} · {s.ip_address} · Last active {formatRelativeDate(s.last_active_at)}
            </div>
          </div>
          {!s.is_current && (
            <button onClick={() => revoke(s.id)}
              style={{ padding: '6px 12px', background: 'var(--bg)', color: 'var(--red)',
                border: '1px solid var(--red)', borderRadius: '6px',
                fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
            >Revoke</button>
          )}
        </div>
      ))}
      
      {sessions.filter(s => !s.is_current).length > 0 && (
        <div style={{ padding: '14px 24px' }}>
          <button onClick={revokeAllOthers}
            style={{ padding: '8px 14px', background: 'var(--bg)', color: 'var(--red)',
              border: '1px solid var(--red)', borderRadius: '6px',
              fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
          >Sign out of all other sessions</button>
        </div>
      )}
    </div>
  );
}
