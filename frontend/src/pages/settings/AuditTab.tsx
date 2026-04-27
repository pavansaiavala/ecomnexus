import { useState, useEffect, useCallback } from 'react';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { formatDateTime } from '../../lib/utils';

interface AuditEntry {
  id: string;
  user_name: string;
  user_email: string;
  action: string;
  model_name: string;
  object_id: string;
  ip_address: string;
  created_at: string;
  changes: any;
}

const ACTION_COLORS: Record<string, string> = {
  CREATE: 'var(--green)',
  UPDATE: 'var(--blue)',
  DELETE: 'var(--red)',
  SOFT_DELETE: 'var(--amber)',
  LOGIN: 'var(--teal)',
  LOGOUT: 'var(--text-muted)',
  LOGIN_FAILED: 'var(--red)',
  ACCOUNT_LOCKED: 'var(--red)',
  PASSWORD_CHANGED: 'var(--purple)',
  MFA_ENROLLED: 'var(--green)',
  API_KEY_CREATE: 'var(--purple)',
  API_KEY_REVOKE: 'var(--red)',
  ROLE_CHANGE: 'var(--amber)',
};

// FeatureGate stub
function FeatureGate({ feature, minPlan, children }: { feature?: string; minPlan?: string; children: React.ReactNode }) {
  const { user } = useAuth() as { user: { plan?: string; features?: string[] } | null };
  const planOk = !minPlan || (user?.plan === 'ENTERPRISE' || user?.plan === minPlan || (minPlan === 'GROWTH' && user?.plan === 'STARTER'));
  const featureOk = !feature || user?.features?.includes(feature);
  if (!planOk || !featureOk) {
    return (
      <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
        <div style={{ fontSize: '40px', marginBottom: '16px' }}>🔒</div>
        <h3 style={{ fontSize: '16px', fontWeight: 600, marginBottom: '8px' }}>Upgrade Required</h3>
        <p style={{ fontSize: '13px' }}>This feature is available on the {minPlan || 'higher'} plan.</p>
      </div>
    );
  }
  return <>{children}</>;
}

export default function AuditTab() {
  const { success, error: showError } = useToast();
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    start_date: new Date(Date.now() - 7 * 864e5).toISOString().split('T')[0],
    end_date: new Date().toISOString().split('T')[0],
    action: '',
    user_email: '',
  });
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.audit.list(filters);
      setLogs((res as any).results ?? []);
    } catch {
      showError('Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }, [filters, showError]);

  useEffect(() => { load(); }, [load]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const res = await api.audit.export({ ...filters, format: 'CSV' }) as { result_url?: string };
      if (res.result_url) {
        window.open(res.result_url, '_blank');
        success('Export downloaded');
      } else {
        // Poll if async
        success('Export started. Check Reports for download link.');
      }
    } catch {
      showError('Export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <FeatureGate feature="audit_log_export" minPlan="GROWTH">
      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)',
        borderRadius: 'var(--radius)', overflow: 'hidden' }}>
        
        {/* Filter bar */}
        <div style={{ padding: '16px', borderBottom: '1px solid var(--card-border)',
          display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="date"
            value={filters.start_date}
            onChange={(e) => setFilters({ ...filters, start_date: e.target.value })}
            style={filterInputStyle()}
          />
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>to</span>
          <input
            type="date"
            value={filters.end_date}
            onChange={(e) => setFilters({ ...filters, end_date: e.target.value })}
            style={filterInputStyle()}
          />
          <select
            value={filters.action}
            onChange={(e) => setFilters({ ...filters, action: e.target.value })}
            style={filterInputStyle()}
          >
            <option value="">All actions</option>
            <option value="CREATE">Create</option>
            <option value="UPDATE">Update</option>
            <option value="DELETE">Delete</option>
            <option value="LOGIN">Login</option>
            <option value="LOGIN_FAILED">Failed Login</option>
            <option value="ACCOUNT_LOCKED">Account Locked</option>
            <option value="PASSWORD_CHANGED">Password Changed</option>
            <option value="MFA_ENROLLED">MFA Enrolled</option>
            <option value="API_KEY_CREATE">API Key Created</option>
            <option value="API_KEY_REVOKE">API Key Revoked</option>
            <option value="ROLE_CHANGE">Role Change</option>
          </select>
          <input
            type="text"
            value={filters.user_email}
            onChange={(e) => setFilters({ ...filters, user_email: e.target.value })}
            placeholder="Filter by user email..."
            style={{ ...filterInputStyle(), flex: 1, minWidth: '200px' }}
          />
          <button onClick={exportCsv} disabled={exporting}
            style={{ padding: '8px 14px', background: 'var(--purple)', color: '#fff',
              border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 600,
              cursor: exporting ? 'not-allowed' : 'pointer', opacity: exporting ? 0.6 : 1 }}
          >{exporting ? 'Exporting...' : '↓ Export CSV'}</button>
        </div>

        {/* Table */}
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: 'rgba(0,0,0,0.02)', borderBottom: '1px solid rgba(0,0,0,0.06)' }}>
              {['Time', 'User', 'Action', 'Entity', 'Object ID', 'IP'].map(h => (
                <th key={h} style={{
                  padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700,
                  textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)',
                }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading...</td></tr>
            ) : logs.length === 0 ? (
              <tr><td colSpan={6} style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
                No audit entries for this range
              </td></tr>
            ) : logs.map(log => (
              <tr key={log.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                <td style={{ padding: '10px 16px', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--mono)' }}>
                  {formatDateTime(log.created_at)}
                </td>
                <td style={{ padding: '10px 16px', fontSize: '12px' }}>
                  <div style={{ fontWeight: 600 }}>{log.user_name || 'System'}</div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{log.user_email}</div>
                </td>
                <td style={{ padding: '10px 16px' }}>
                  <span style={{
                    padding: '3px 8px', borderRadius: '4px', fontSize: '10px', fontWeight: 700,
                    background: `color-mix(in srgb, ${ACTION_COLORS[log.action] ?? '#6b7280'} 15%, transparent)`,
                    color: ACTION_COLORS[log.action] ?? 'var(--text-muted)',
                  }}>{log.action.replace(/_/g, ' ')}</span>
                </td>
                <td style={{ padding: '10px 16px', fontSize: '12px', fontFamily: 'var(--mono)' }}>
                  {log.model_name}
                </td>
                <td style={{ padding: '10px 16px', fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--mono)' }}>
                  {log.object_id ? log.object_id.slice(0, 8) : '—'}
                </td>
                <td style={{ padding: '10px 16px', fontSize: '11px', fontFamily: 'var(--mono)', color: 'var(--text-muted)' }}>
                  {log.ip_address || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </FeatureGate>
  );
}

const filterInputStyle = () => ({
  padding: '7px 10px', border: '1px solid var(--cream3)',
  borderRadius: '6px', fontSize: '12px', background: 'var(--bg)',
  outline: 'none', fontFamily: 'var(--font)',
});
