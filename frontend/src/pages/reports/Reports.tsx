import { useState, useEffect, useCallback } from 'react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import { formatDateTime } from '../../lib/utils';
import ReportBuilderModal from '../../components/reports/ReportBuilderModal';
import ReportScheduleModal from '../../components/reports/ReportScheduleModal';
import ReportRunPanel from '../../components/reports/ReportRunPanel';
import EmptyState from '../../components/ui/EmptyState';

interface ReportDefinition {
  id: string;
  name: string;
  description: string;
  domain: string;
  created_by_name: string;
  is_shared: boolean;
  schedule: null | { frequency: string; next_run_at?: string };
  last_run_at: string | null;
  last_run_row_count: number | null;
}

const DOMAIN_LABELS: Record<string, string> = {
  orders: 'Orders',
  returns: 'Returns',
  inventory: 'Inventory',
  customers: 'Customers',
  finance: 'Finance',
  vendors: 'Vendors',
  logistics: 'Logistics',
  engagement: 'Engagement',
};

const DOMAIN_ICONS: Record<string, string> = {
  orders: '📦', returns: '↩️', inventory: '📊',
  customers: '👥', finance: '💰', vendors: '🏢',
  logistics: '🚚', engagement: '💬',
};

const DOMAIN_TABS = ['all', 'orders', 'returns', 'inventory', 'customers', 'finance', 'vendors', 'logistics'] as const;
type DomainTab = typeof DOMAIN_TABS[number];

// RequireAccess stub — replaced by real implementation when auth module is linked
function RequireAccess({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export default function Reports() {
  const { success, error: showError } = useToast();
  const [reports, setReports] = useState<ReportDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [domainTab, setDomainTab] = useState<DomainTab>('all');
  const [editing, setEditing] = useState<ReportDefinition | 'new' | null>(null);
  const [scheduling, setScheduling] = useState<ReportDefinition | null>(null);
  const [runningReport, setRunningReport] = useState<ReportDefinition | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.reports.listTemplates();
      setReports((res as any).results ?? []);
    } catch {
      showError('Failed to load reports');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => { load(); }, [load]);

  const duplicate = async (report: ReportDefinition) => {
    try {
      await api.reports.createTemplate({
        ...report,
        name: `${report.name} (Copy)`,
        id: undefined,
      });
      success('Report duplicated');
      load();
    } catch {
      showError('Duplicate failed');
    }
  };

  const deleteReport = async (report: ReportDefinition) => {
    if (!confirm(`Delete "${report.name}"?`)) return;
    try {
      await api.reports.deleteTemplate(report.id);
      success('Report deleted');
      load();
    } catch {
      showError('Delete failed');
    }
  };

  const filtered = domainTab === 'all'
    ? reports
    : reports.filter(r => r.domain === domainTab);

  return (
    <RequireAccess>
      <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>

        {/* Page header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px' }}>
          <div>
            <h1 style={{ fontSize: '24px', fontWeight: 700 }}>Reports</h1>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>
              Build custom reports with filters, scheduling, and CSV/Excel export
            </p>
          </div>
          <button
            onClick={() => setEditing('new')}
            className="nx-btn nx-btn-primary"
            style={{ padding: '10px 18px' }}
          >+ New Report</button>
        </div>

        {/* ─── Dashboards overview ─────────────────────────────────── */}
        <ReportsDashboards />


        {/* Domain filter tabs */}
        <div style={{
          display: 'flex', gap: '2px', marginBottom: '16px',
          background: 'var(--cream2)', borderRadius: '8px', padding: '4px',
          width: 'fit-content',
        }}>
          {DOMAIN_TABS.map(tab => (
            <button
              key={tab}
              onClick={() => setDomainTab(tab)}
              style={{
                padding: '6px 14px',
                background: domainTab === tab ? '#fff' : 'transparent',
                border: 'none', borderRadius: '6px',
                fontSize: '12px', fontWeight: domainTab === tab ? 700 : 500,
                color: domainTab === tab ? 'var(--text-primary)' : 'var(--text-muted)',
                cursor: 'pointer',
                boxShadow: domainTab === tab ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                transition: 'all 0.15s',
                textTransform: 'capitalize',
              }}
            >
              {tab === 'all' ? 'All' : DOMAIN_LABELS[tab]}
              {tab !== 'all' && (
                <span style={{ marginLeft: '5px', fontSize: '10px', color: 'var(--text-muted)' }}>
                  {reports.filter(r => r.domain === tab).length > 0
                    ? `(${reports.filter(r => r.domain === tab).length})`
                    : ''}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Table */}
        <div style={{
          background: 'var(--card-bg)', border: '1px solid var(--card-border)',
          borderRadius: 'var(--radius)', overflow: 'hidden',
        }}>
          {loading ? (
            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading...</div>
          ) : filtered.length === 0 ? (
            <EmptyState
              type="reports"
              title={domainTab === 'all' ? 'Build your first report' : `No ${DOMAIN_LABELS[domainTab] ?? domainTab} reports`}
              description="Create custom reports with any combination of filters, columns, and scheduling"
              actionLabel="+ New Report"
              onAction={() => setEditing('new')}
            />
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'rgba(0,0,0,0.02)', borderBottom: '1px solid rgba(0,0,0,0.06)' }}>
                  {['Name', 'Domain', 'Created By', 'Schedule', 'Last Run', 'Actions'].map(h => (
                    <th key={h} style={{
                      padding: '10px 16px', textAlign: 'left',
                      fontSize: '11px', fontWeight: 700, textTransform: 'uppercase',
                      letterSpacing: '0.06em', color: 'var(--text-muted)',
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map(r => (
                  <tr key={r.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                    {/* Name */}
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '16px' }}>{DOMAIN_ICONS[r.domain] ?? '📄'}</span>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '13px', fontWeight: 600 }}>{r.name}</span>
                            {r.is_shared && (
                              <span style={{
                                padding: '2px 6px', borderRadius: '4px',
                                background: 'rgba(99,102,241,0.1)', color: '#6366f1',
                                fontSize: '10px', fontWeight: 700,
                              }}>Shared</span>
                            )}
                          </div>
                          {r.description && (
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>{r.description}</div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Domain */}
                    <td style={{ padding: '14px 16px', fontSize: '12px', whiteSpace: 'nowrap' }}>
                      {DOMAIN_ICONS[r.domain] ?? ''} {DOMAIN_LABELS[r.domain] ?? r.domain}
                    </td>

                    {/* Created by */}
                    <td style={{ padding: '14px 16px', fontSize: '12px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                      {r.created_by_name ?? '—'}
                    </td>

                    {/* Schedule */}
                    <td style={{ padding: '14px 16px', fontSize: '12px', whiteSpace: 'nowrap' }}>
                      {r.schedule ? (
                        <span style={{
                          padding: '3px 8px', borderRadius: '4px',
                          background: 'rgba(139,92,246,0.1)', color: '#7c3aed',
                          fontSize: '10px', fontWeight: 700,
                        }}>
                          📅 {r.schedule.frequency}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>

                    {/* Last run */}
                    <td style={{ padding: '14px 16px', fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                      {r.last_run_at ? (
                        <>
                          <div>{formatDateTime(r.last_run_at)}</div>
                          {r.last_run_row_count !== null && (
                            <div style={{ fontSize: '10px' }}>{r.last_run_row_count.toLocaleString()} rows</div>
                          )}
                        </>
                      ) : 'Never'}
                    </td>

                    {/* Actions */}
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ display: 'flex', gap: '4px', flexWrap: 'nowrap' }}>
                        <button onClick={() => setRunningReport(r)} style={actionBtn('var(--orange)', true)}>▶ Run</button>
                        <button onClick={() => setEditing(r)} style={actionBtn()}>Edit</button>
                        <button onClick={() => setScheduling(r)} style={actionBtn()}>Schedule</button>
                        <button onClick={() => duplicate(r)} style={actionBtn()}>Duplicate</button>
                        <button onClick={() => deleteReport(r)} style={actionBtn('var(--red)')}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {editing && (
        <ReportBuilderModal
          report={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}
      {scheduling && (
        <ReportScheduleModal
          report={scheduling}
          onClose={() => setScheduling(null)}
          onSaved={() => { setScheduling(null); load(); }}
        />
      )}
      {runningReport && (
        <ReportRunPanel
          report={runningReport}
          onClose={() => setRunningReport(null)}
        />
      )}
    </RequireAccess>
  );
}

const actionBtn = (color?: string, primary?: boolean): React.CSSProperties => ({
  padding: '5px 10px',
  background: primary ? color : '#fff',
  color: primary ? '#fff' : (color ?? 'var(--text-primary)'),
  border: `1px solid ${color ?? 'var(--cream3)'}`,
  borderRadius: '5px', fontSize: '11px', fontWeight: 600, cursor: 'pointer',
  whiteSpace: 'nowrap',
});

// ─── Dashboards Overview (cross-domain KPIs on the Reports page) ─────────────

interface DashCard {
  label: string;
  value: string;
  sub: string;
  tint: 'purple' | 'blue' | 'green' | 'lemon' | 'teal' | 'pink';
}

function ReportsDashboards() {
  const [cards, setCards] = useState<DashCard[]>([]);
  const [trend, setTrend] = useState<{ day: string; orders: number; revenue: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
    const dateFrom = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const params = { date_from: dateFrom, page_size: 1000, ordering: '-created_at' };

    const safe = <T,>(p: Promise<T>) => p.then((v) => v).catch(() => null as any);

    Promise.all([
      safe(api.orders.list(params as any)),
      safe(api.returns.list(params as any)),
      safe((api as any).customers?.list ? (api as any).customers.list({ page_size: 1 }) : Promise.resolve(null)),
      safe(api.inventory.list({ page_size: 1, low_stock: 1 } as any)),
    ]).then(([ordRes, retRes, custRes, invRes]: any[]) => {
      if (cancelled) return;
      const orders: any[] = ordRes?.results || ordRes || [];
      const returns: any[] = retRes?.results || retRes || [];
      const totalOrders = typeof ordRes?.count === 'number' ? ordRes.count : orders.length;
      const totalRevenue = orders.reduce((s: number, o: any) => s + (o.total_paise || o.total_amount || 0), 0);
      const totalReturns = typeof retRes?.count === 'number' ? retRes.count : returns.length;
      const totalCustomers = typeof custRes?.count === 'number' ? custRes.count : 0;
      const lowStock = typeof invRes?.count === 'number' ? invRes.count : 0;
      const avgOrder = totalOrders > 0 ? totalRevenue / totalOrders : 0;
      const returnRate = totalOrders > 0 ? (totalReturns / totalOrders) * 100 : 0;

      // Trend: group orders by day
      const byDay = new Map<string, { orders: number; revenue: number }>();
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
        byDay.set(d, { orders: 0, revenue: 0 });
      }
      orders.forEach((o: any) => {
        const day = String(o.placed_at || o.created_at || '').slice(0, 10);
        if (!day) return;
        const row = byDay.get(day);
        if (row) {
          row.orders += 1;
          row.revenue += (o.total_paise || o.total_amount || 0);
        }
      });
      setTrend(Array.from(byDay.entries()).map(([day, v]) => ({ day, ...v })));

      setCards([
        { label: 'Orders', value: totalOrders.toLocaleString(), sub: `last ${days} days`, tint: 'purple' },
        { label: 'Revenue', value: '₹' + (totalRevenue / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 }), sub: `last ${days} days`, tint: 'green' },
        { label: 'Avg order value', value: '₹' + (avgOrder / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 }), sub: 'per order', tint: 'blue' },
        { label: 'Return rate', value: returnRate.toFixed(1) + '%', sub: `${totalReturns} returns`, tint: 'pink' },
        { label: 'Low stock SKUs', value: lowStock.toLocaleString(), sub: 'need reorder', tint: 'lemon' },
        { label: 'Customers', value: totalCustomers.toLocaleString(), sub: 'total in directory', tint: 'teal' },
      ]);
      setLoading(false);
    });

    return () => { cancelled = true; };
  }, [range]);

  const maxOrders = Math.max(1, ...trend.map((t) => t.orders));

  return (
    <div className="nx-card" style={{ marginBottom: 20 }}>
      <div className="nx-card-head">
        <div>
          <div className="nx-card-title">Dashboards</div>
          <div className="nx-card-sub">Real-time KPIs across orders, revenue, returns and inventory</div>
        </div>
        <div style={{ display: 'inline-flex', gap: 4, padding: 3, background: 'var(--bg-secondary)', borderRadius: 24 }}>
          {(['7d', '30d', '90d'] as const).map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className="nx-btn"
              style={{
                padding: '6px 12px', borderRadius: 20, border: 'none',
                background: r === range ? 'var(--bg)' : 'transparent',
                boxShadow: r === range ? 'var(--shadow-sm)' : 'none',
                color: r === range ? 'var(--text-primary)' : 'var(--text-muted)',
                fontWeight: r === range ? 600 : 500, fontSize: 12,
              }}
            >
              {r === '7d' ? '7d' : r === '30d' ? '30d' : '90d'}
            </button>
          ))}
        </div>
      </div>
      <div className="nx-card-body">
        {/* KPI grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 18 }}>
          {loading
            ? Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="nx-skeleton" style={{ height: 84, borderRadius: 14 }} />
              ))
            : cards.map((c) => (
                <div key={c.label} className="nx-kpi-card" style={{ padding: '14px 16px' }}>
                  <div className="nx-kpi-head">
                    <span className="nx-kpi-label">{c.label}</span>
                    <span className={`nx-kpi-icon ${c.tint}`} style={{ width: 22, height: 22 }} />
                  </div>
                  <div className="nx-kpi-value" style={{ fontSize: 22, fontFamily: 'var(--mono)' }}>{c.value}</div>
                  <div className="nx-kpi-foot"><span style={{ color: 'var(--text-muted)' }}>{c.sub}</span></div>
                </div>
              ))
          }
        </div>
        {/* Simple bar trend for orders per day */}
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 }}>
            Orders per day
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 120, padding: '6px 2px' }}>
            {loading
              ? <div className="nx-skeleton" style={{ flex: 1, height: '100%' }} />
              : trend.length === 0
                ? <div style={{ color: 'var(--text-muted)', fontSize: 12, padding: 20 }}>No data in this range.</div>
                : trend.map((t) => {
                    const h = (t.orders / maxOrders) * 100;
                    return (
                      <div
                        key={t.day}
                        title={`${t.day}: ${t.orders} orders, ₹${(t.revenue / 100).toLocaleString('en-IN')}`}
                        style={{
                          flex: 1,
                          height: `${Math.max(2, h)}%`,
                          background: t.orders > 0
                            ? 'linear-gradient(180deg, var(--purple) 0%, var(--blue) 100%)'
                            : 'var(--bg-tertiary)',
                          borderRadius: 3,
                          transition: 'height 0.3s ease',
                        }}
                      />
                    );
                  })
            }
          </div>
        </div>
      </div>
    </div>
  );
}
