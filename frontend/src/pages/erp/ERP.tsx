import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Database, Link2, AlertCircle, CheckCircle, XCircle, Clock } from 'lucide-react';
import api from '../../services/api';

interface SyncLog {
  id: string;
  system?: string;
  entity_type?: string;
  direction?: 'INBOUND' | 'OUTBOUND';
  status?: 'SUCCESS' | 'FAILED' | 'PENDING' | 'PARTIAL';
  records_processed?: number;
  errors?: number;
  started_at?: string;
  completed_at?: string;
  message?: string;
}

interface Mapping {
  id: string;
  entity_type?: string;
  nexus_field?: string;
  erp_field?: string;
  system?: string;
  is_active?: boolean;
}

const STATUS_TONE: Record<string, { label: string; tone: string; Icon: any }> = {
  SUCCESS: { label: 'Success', tone: 'green', Icon: CheckCircle },
  FAILED:  { label: 'Failed',  tone: 'red',   Icon: XCircle },
  PENDING: { label: 'Pending', tone: 'lemon', Icon: Clock },
  PARTIAL: { label: 'Partial', tone: 'lemon', Icon: AlertCircle },
};

export default function ERP() {
  const [syncLogs, setSyncLogs] = useState<SyncLog[]>([]);
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [logsRes, mappingsRes]: any = await Promise.all([
        api.erp.listSyncLogs(),
        api.erp.listMappings(),
      ]);
      setSyncLogs(logsRes.results || logsRes || []);
      setMappings(mappingsRes.results || mappingsRes || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load ERP data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const successCount = syncLogs.filter(l => l.status === 'SUCCESS').length;
  const failedCount = syncLogs.filter(l => l.status === 'FAILED').length;
  const activeMappings = mappings.filter(m => m.is_active).length;

  return (
    <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>
      <div className="nx-page-head">
        <div>
          <div className="nx-page-title">ERP Integration</div>
          <div className="nx-page-sub">Monitor sync health with Tally, SAP, Oracle and manage field mappings</div>
        </div>
        <div className="nx-page-actions">
          <button className="nx-btn" onClick={load}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      <div className="nx-kpi-grid">
        {[
          { label: 'Total Syncs', value: syncLogs.length, icon: Database, tone: 'purple' },
          { label: 'Successful', value: successCount, icon: CheckCircle, tone: 'green' },
          { label: 'Failed', value: failedCount, icon: XCircle, tone: 'red' },
          { label: 'Active Mappings', value: activeMappings, icon: Link2, tone: 'blue' },
        ].map((k, i) => {
          const Icon = k.icon;
          return (
            <div key={i} className="nx-kpi-card">
              <div className="nx-kpi-head">
                <div className="nx-kpi-label">{k.label}</div>
                <div className={`nx-kpi-icon ${k.tone}`}><Icon /></div>
              </div>
              <div className="nx-kpi-value">{k.value}</div>
            </div>
          );
        })}
      </div>

      {error && (
        <div style={{ margin: '0 0 16px', padding: '14px 18px', background: 'var(--red-light)', color: 'var(--red-dark)', borderRadius: '10px' }}>
          {error}
        </div>
      )}

      <div className="nx-grid-2">
        <div className="nx-card">
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">Recent Sync Activity</div>
              <div className="nx-card-sub">Last 20 sync operations across ERP systems</div>
            </div>
          </div>
          <div className="nx-card-body p0">
            {loading ? (
              <div style={{ padding: '24px' }}>
                {[0, 1, 2].map(i => (
                  <div key={i} className="nx-skeleton" style={{ height: '44px', borderRadius: '8px', marginBottom: '8px' }} />
                ))}
              </div>
            ) : syncLogs.length === 0 ? (
              <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                <Database size={32} style={{ opacity: 0.3, margin: '0 auto 10px' }} />
                <div style={{ fontSize: '13px' }}>No sync history yet</div>
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-light)' }}>
                    {['System', 'Entity', 'Direction', 'Status', 'Records', 'When'].map(h => (
                      <th key={h} style={{ padding: '10px 14px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {syncLogs.slice(0, 20).map(l => {
                    const tone = STATUS_TONE[l.status || 'PENDING'] || STATUS_TONE.PENDING;
                    const StatusIcon = tone.Icon;
                    return (
                      <tr key={l.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                        <td style={{ padding: '12px 14px', fontSize: '13px', fontWeight: 600 }}>{l.system || '—'}</td>
                        <td style={{ padding: '12px 14px', fontSize: '12px', color: 'var(--text-secondary)' }}>{l.entity_type || '—'}</td>
                        <td style={{ padding: '12px 14px', fontSize: '12px', color: 'var(--text-muted)' }}>{l.direction || '—'}</td>
                        <td style={{ padding: '12px 14px' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '20px', background: `var(--${tone.tone}-light)`, color: `var(--${tone.tone}-dark)` }}>
                            <StatusIcon size={11} /> {tone.label}
                          </span>
                        </td>
                        <td style={{ padding: '12px 14px', fontSize: '12px' }}>{l.records_processed || 0}</td>
                        <td style={{ padding: '12px 14px', fontSize: '11px', color: 'var(--text-muted)' }}>{l.started_at ? new Date(l.started_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="nx-card">
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">Field Mappings</div>
              <div className="nx-card-sub">{activeMappings} active of {mappings.length}</div>
            </div>
          </div>
          <div className="nx-card-body">
            {loading ? (
              <div>
                {[0, 1, 2].map(i => (
                  <div key={i} className="nx-skeleton" style={{ height: '36px', borderRadius: '8px', marginBottom: '8px' }} />
                ))}
              </div>
            ) : mappings.length === 0 ? (
              <div style={{ padding: '28px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                No field mappings configured
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {mappings.slice(0, 12).map(m => (
                  <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', background: 'var(--bg-secondary)', borderRadius: '8px', fontSize: '12px' }}>
                    <span style={{ fontFamily: 'var(--mono)', fontWeight: 600 }}>{m.nexus_field || '—'}</span>
                    <span style={{ color: 'var(--text-muted)' }}>→</span>
                    <span style={{ fontFamily: 'var(--mono)', color: 'var(--purple-dark)' }}>{m.erp_field || '—'}</span>
                    <span style={{ marginLeft: 'auto', fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '12px', background: m.is_active ? 'var(--green-light)' : 'var(--bg-tertiary)', color: m.is_active ? 'var(--green-dark)' : 'var(--text-muted)' }}>
                      {m.is_active ? 'ACTIVE' : 'PAUSED'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
