import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, ShieldCheck, AlertTriangle, CheckCircle, Clock } from 'lucide-react';
import api from '../../services/api';

interface WarrantyRecord {
  id: string;
  claim_number?: string;
  product_name?: string;
  customer_name?: string;
  purchase_date?: string;
  warranty_expires_at?: string;
  status?: 'REGISTERED' | 'CLAIM_SUBMITTED' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED' | 'RESOLVED' | 'EXPIRED';
  issue?: string;
  created_at?: string;
}

const STATUS_TONE: Record<string, { label: string; tone: string }> = {
  REGISTERED:      { label: 'Registered',      tone: 'blue' },
  CLAIM_SUBMITTED: { label: 'Claim Submitted', tone: 'lemon' },
  IN_REVIEW:       { label: 'In Review',       tone: 'lemon' },
  APPROVED:        { label: 'Approved',        tone: 'green' },
  REJECTED:        { label: 'Rejected',        tone: 'red' },
  RESOLVED:        { label: 'Resolved',        tone: 'green' },
  EXPIRED:         { label: 'Expired',         tone: 'red' },
};

export default function Warranty() {
  const [records, setRecords] = useState<WarrantyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res: any = await api.warranty.listRecords();
      setRecords(res.results || res || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load warranty data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const activeClaims = records.filter(r => ['CLAIM_SUBMITTED', 'IN_REVIEW'].includes(r.status || '')).length;
  const approved = records.filter(r => r.status === 'APPROVED' || r.status === 'RESOLVED').length;
  const rejected = records.filter(r => r.status === 'REJECTED' || r.status === 'EXPIRED').length;

  return (
    <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>
      <div className="nx-page-head">
        <div>
          <div className="nx-page-title">Warranty Management</div>
          <div className="nx-page-sub">Track product warranties, handle claims and reconcile replacements</div>
        </div>
        <div className="nx-page-actions">
          <button className="nx-btn" onClick={load}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      <div className="nx-kpi-grid">
        {[
          { label: 'Total Records', value: records.length, icon: ShieldCheck, tone: 'purple' },
          { label: 'Active Claims', value: activeClaims, icon: Clock, tone: 'lemon' },
          { label: 'Approved', value: approved, icon: CheckCircle, tone: 'green' },
          { label: 'Rejected/Expired', value: rejected, icon: AlertTriangle, tone: 'red' },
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

      <div className="nx-card">
        <div className="nx-card-head">
          <div>
            <div className="nx-card-title">Warranty Records</div>
            <div className="nx-card-sub">Customer registrations and active claims</div>
          </div>
        </div>
        <div className="nx-card-body p0">
          {loading ? (
            <div style={{ padding: '24px' }}>
              {[0, 1, 2, 3].map(i => (
                <div key={i} className="nx-skeleton" style={{ height: '44px', borderRadius: '8px', marginBottom: '8px' }} />
              ))}
            </div>
          ) : error ? (
            <div style={{ margin: '16px', padding: '14px 18px', background: 'var(--red-light)', color: 'var(--red-dark)', borderRadius: '10px' }}>
              {error}
            </div>
          ) : records.length === 0 ? (
            <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <ShieldCheck size={36} style={{ opacity: 0.3, margin: '0 auto 10px' }} />
              <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>No warranty records</div>
              <div style={{ fontSize: '12px', marginTop: '4px' }}>Registrations and claims will appear here</div>
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-light)' }}>
                  {['Claim #', 'Product', 'Customer', 'Purchased', 'Expires', 'Status'].map(h => (
                    <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {records.map(r => {
                  const tone = STATUS_TONE[r.status || ''] || { label: r.status || '—', tone: 'blue' };
                  return (
                    <tr key={r.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                      <td style={{ padding: '13px 16px', fontSize: '13px', fontFamily: 'var(--mono)', fontWeight: 600 }}>{r.claim_number || r.id.slice(0, 8)}</td>
                      <td style={{ padding: '13px 16px', fontSize: '13px' }}>{r.product_name || '—'}</td>
                      <td style={{ padding: '13px 16px', fontSize: '13px', color: 'var(--text-secondary)' }}>{r.customer_name || '—'}</td>
                      <td style={{ padding: '13px 16px', fontSize: '12px', color: 'var(--text-muted)' }}>{r.purchase_date ? new Date(r.purchase_date).toLocaleDateString('en-IN') : '—'}</td>
                      <td style={{ padding: '13px 16px', fontSize: '12px', color: 'var(--text-muted)' }}>{r.warranty_expires_at ? new Date(r.warranty_expires_at).toLocaleDateString('en-IN') : '—'}</td>
                      <td style={{ padding: '13px 16px' }}>
                        <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '20px', background: `var(--${tone.tone}-light)`, color: `var(--${tone.tone}-dark)` }}>{tone.label}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
