import { useState, useEffect, useCallback } from 'react';
import { Loader2, RefreshCw, Store, DollarSign, Users, ShoppingBag } from 'lucide-react';
import api from '../../services/api';

interface POSSession {
  id: string;
  terminal_name?: string;
  cashier_name?: string;
  opened_at?: string;
  closed_at?: string | null;
  status?: 'OPEN' | 'CLOSED' | 'RECONCILED';
  total_sales?: number;
  transaction_count?: number;
  opening_float?: number;
  closing_float?: number;
}

export default function POS() {
  const [sessions, setSessions] = useState<POSSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res: any = await api.pos.listSessions();
      setSessions(res.results || res || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load POS sessions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openCount = sessions.filter(s => s.status === 'OPEN').length;
  const closedCount = sessions.filter(s => s.status === 'CLOSED' || s.status === 'RECONCILED').length;
  const totalSales = sessions.reduce((sum, s) => sum + (s.total_sales || 0), 0);
  const txCount = sessions.reduce((sum, s) => sum + (s.transaction_count || 0), 0);

  return (
    <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>
      <div className="nx-page-head">
        <div>
          <div className="nx-page-title">Point of Sale</div>
          <div className="nx-page-sub">Manage POS terminal sessions, cash reconciliation and in-store sales</div>
        </div>
        <div className="nx-page-actions">
          <button className="nx-btn" onClick={load}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      <div className="nx-kpi-grid">
        {[
          { label: 'Open Sessions', value: openCount, icon: Store, tone: 'green' },
          { label: 'Closed Today', value: closedCount, icon: Users, tone: 'blue' },
          { label: 'Total Sales', value: `₹${totalSales.toLocaleString('en-IN')}`, icon: DollarSign, tone: 'purple' },
          { label: 'Transactions', value: txCount, icon: ShoppingBag, tone: 'lemon' },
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
            <div className="nx-card-title">POS Sessions</div>
            <div className="nx-card-sub">Terminal activity and cash reconciliation</div>
          </div>
        </div>
        <div className="nx-card-body p0">
          {loading ? (
            <div style={{ padding: '24px' }}>
              {[0, 1, 2].map(i => (
                <div key={i} className="nx-skeleton" style={{ height: '48px', borderRadius: '8px', marginBottom: '8px' }} />
              ))}
            </div>
          ) : error ? (
            <div style={{ margin: '16px', padding: '14px 18px', background: 'var(--red-light)', color: 'var(--red-dark)', border: '1px solid var(--red-light)', borderRadius: '10px' }}>
              {error}
            </div>
          ) : sessions.length === 0 ? (
            <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Store size={36} style={{ opacity: 0.3, margin: '0 auto 10px' }} />
              <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>No POS sessions yet</div>
              <div style={{ fontSize: '12px', marginTop: '4px' }}>Open a terminal to start recording in-store sales</div>
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-light)' }}>
                  {['Terminal', 'Cashier', 'Opened', 'Closed', 'Status', 'Sales', 'Transactions'].map(h => (
                    <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sessions.map(s => {
                  const isOpen = s.status === 'OPEN';
                  const tone = isOpen ? 'green' : s.status === 'RECONCILED' ? 'purple' : 'blue';
                  return (
                    <tr key={s.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                      <td style={{ padding: '13px 16px', fontSize: '13px', fontWeight: 600 }}>{s.terminal_name || '—'}</td>
                      <td style={{ padding: '13px 16px', fontSize: '13px', color: 'var(--text-secondary)' }}>{s.cashier_name || '—'}</td>
                      <td style={{ padding: '13px 16px', fontSize: '12px', color: 'var(--text-muted)' }}>{s.opened_at ? new Date(s.opened_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</td>
                      <td style={{ padding: '13px 16px', fontSize: '12px', color: 'var(--text-muted)' }}>{s.closed_at ? new Date(s.closed_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</td>
                      <td style={{ padding: '13px 16px' }}>
                        <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '20px', background: `var(--${tone}-light)`, color: `var(--${tone}-dark)` }}>{s.status || 'UNKNOWN'}</span>
                      </td>
                      <td style={{ padding: '13px 16px', fontSize: '13px', fontFamily: 'var(--mono)', fontWeight: 600 }}>₹{(s.total_sales || 0).toLocaleString('en-IN')}</td>
                      <td style={{ padding: '13px 16px', fontSize: '13px' }}>{s.transaction_count || 0}</td>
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
