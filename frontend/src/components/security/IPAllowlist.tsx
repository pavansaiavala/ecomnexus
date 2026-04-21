import { useState, useEffect } from 'react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

interface AllowlistEntry {
  id: string;
  ip_cidr: string;
  label: string;
  created_at: string;
}

interface Config {
  enabled: boolean;
  current_ip: string;
  entries: AllowlistEntry[];
}

export default function IPAllowlist() {
  const { success, error: showError } = useToast();
  const [config, setConfig] = useState<Config | null>(null);
  const [loading, setLoading] = useState(true);
  const [newIp, setNewIp] = useState('');
  const [newLabel, setNewLabel] = useState('');

  const load = () => {
    api.security.getAllowlist().then((data: Config) => {
      setConfig(data);
      setLoading(false);
    });
  };

  useEffect(() => { load(); }, []);

  const toggleEnabled = async () => {
    if (!config) return;
    if (!config.enabled) {
      // Enabling — show strong warning
      const currentInList = config.entries.some(e => e.ip_cidr === config.current_ip || e.ip_cidr.includes(config.current_ip));
      if (!currentInList) {
        if (!confirm(
          `⚠️ WARNING: Your current IP (${config.current_ip}) is not in the allowlist.\n\n` +
          `Enabling the allowlist will BLOCK your current access.\n\n` +
          `Add your IP first, or continue only if you have alternate access.`
        )) return;
      }
    }

    try {
      await api.security.toggleAllowlist(!config.enabled);
      success(config.enabled ? 'Allowlist disabled' : 'Allowlist enabled');
      load();
    } catch {
      showError('Failed to toggle allowlist');
    }
  };

  const addEntry = async () => {
    if (!newIp.trim()) { showError('Enter an IP or CIDR'); return; }
    try {
      await api.security.addAllowlist({ ip_cidr: newIp.trim(), label: newLabel.trim() });
      success('IP added to allowlist');
      setNewIp('');
      setNewLabel('');
      load();
    } catch (err: any) {
      showError(err?.response?.data?.error?.message ?? 'Failed to add');
    }
  };

  const removeEntry = async (id: string) => {
    if (!confirm('Remove this IP from allowlist?')) return;
    try {
      await api.security.removeAllowlist(id);
      success('Removed');
      load();
    } catch {
      showError('Failed to remove');
    }
  };

  if (loading || !config) return <div style={{ padding: '24px' }}>Loading...</div>;

  return (
    <div>
      {/* Toggle + current IP */}
      <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--cream3)',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: '12px', fontWeight: 600, marginBottom: '2px' }}>
            Allowlist is currently <strong style={{ color: config.enabled ? 'var(--green)' : 'var(--text-muted)' }}>
              {config.enabled ? 'ACTIVE' : 'DISABLED'}
            </strong>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--mono)' }}>
            Your current IP: {config.current_ip}
          </div>
        </div>
        <button onClick={toggleEnabled}
          style={{ padding: '8px 14px',
            background: config.enabled ? '#fff' : 'var(--purple)',
            color: config.enabled ? 'var(--red)' : '#fff',
            border: config.enabled ? '1px solid var(--red)' : 'none',
            borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
        >{config.enabled ? 'Disable Allowlist' : 'Enable Allowlist'}</button>
      </div>

      {/* Add entry */}
      <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--cream3)',
        display: 'flex', gap: '8px' }}>
        <input
          type="text"
          value={newIp}
          onChange={(e) => setNewIp(e.target.value)}
          placeholder="IP address or CIDR (e.g. 203.0.113.0/24)"
          style={{ flex: 2, padding: '8px 10px',
            border: '1px solid var(--cream3)', borderRadius: '6px',
            fontSize: '12px', fontFamily: 'var(--mono)', outline: 'none' }}
        />
        <input
          type="text"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          placeholder="Label (e.g. Mumbai Office)"
          style={{ flex: 1, padding: '8px 10px',
            border: '1px solid var(--cream3)', borderRadius: '6px',
            fontSize: '12px', outline: 'none' }}
        />
        <button onClick={addEntry}
          style={{ padding: '8px 16px', background: 'var(--purple)', color: '#fff',
            border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
        >+ Add</button>
      </div>

      {/* Entries */}
      <div>
        {config.entries.length === 0 ? (
          <div style={{ padding: '24px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
            No IP addresses in allowlist yet
          </div>
        ) : (
          config.entries.map(e => (
            <div key={e.id} style={{
              padding: '12px 24px', borderBottom: '1px solid rgba(0,0,0,0.04)',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            }}>
              <div>
                <div style={{ fontFamily: 'var(--mono)', fontSize: '13px', fontWeight: 600 }}>
                  {e.ip_cidr}
                </div>
                {e.label && (
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{e.label}</div>
                )}
              </div>
              <button onClick={() => removeEntry(e.id)}
                style={{ background: 'none', border: 'none', color: 'var(--red)',
                  cursor: 'pointer', fontSize: '16px', padding: '4px 8px' }}
              >×</button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
