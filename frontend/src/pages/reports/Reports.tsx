import { useState, useEffect, useCallback, useMemo } from 'react';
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

type ScheduleFilter = 'all' | 'scheduled' | 'unscheduled';
type SharedFilter = 'all' | 'shared' | 'mine';

export default function Reports() {
  const { success, error: showError } = useToast();
  const [reports, setReports] = useState<ReportDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [domainTab, setDomainTab] = useState<DomainTab>('all');
  const [editing, setEditing] = useState<ReportDefinition | 'new' | null>(null);
  const [scheduling, setScheduling] = useState<ReportDefinition | null>(null);
  const [runningReport, setRunningReport] = useState<ReportDefinition | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>('all');
  const [sharedFilter, setSharedFilter] = useState<SharedFilter>('all');
  const [sinceDays, setSinceDays] = useState<number | null>(null); // last-run filter

  // Selection for bulk export
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [bulkExporting, setBulkExporting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.reports.listTemplates();
      setReports((res as any).results ?? []);
    } catch (e) {
      console.warn('reports list failed', e);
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

  const exportOne = async (r: ReportDefinition) => {
    setExportingId(r.id);
    try {
      const fname = await api.reports.exportExcel(r.id, {}, `${r.name.replace(/[^a-z0-9]+/gi, '_')}.xlsx`);
      success(`Exported ${fname}`);
    } catch (e) {
      console.warn('excel export failed', e);
      showError('Excel export failed');
    } finally {
      setExportingId(null);
    }
  };

  const exportSelection = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBulkExporting(true);
    try {
      const fname = await api.reports.exportBulkExcel(ids);
      success(`Exported ${ids.length} reports to ${fname}`);
      setSelectedIds(new Set());
    } catch (e) {
      console.warn('bulk excel export failed', e);
      // Fallback: loop per-template
      try {
        for (const id of ids) {
          const r = reports.find(x => x.id === id);
          if (r) await api.reports.exportExcel(r.id, {}, `${r.name.replace(/[^a-z0-9]+/gi, '_')}.xlsx`);
        }
        success(`Exported ${ids.length} reports (sequential)`);
        setSelectedIds(new Set());
      } catch {
        showError('Bulk export failed');
      }
    } finally {
      setBulkExporting(false);
    }
  };

  const toggleSel = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) => {
      if (domainTab !== 'all' && r.domain !== domainTab) return false;
      if (q && !(r.name.toLowerCase().includes(q) || (r.description || '').toLowerCase().includes(q))) return false;
      if (scheduleFilter === 'scheduled' && !r.schedule) return false;
      if (scheduleFilter === 'unscheduled' && r.schedule) return false;
      if (sharedFilter === 'shared' && !r.is_shared) return false;
      if (sharedFilter === 'mine' && r.is_shared) return false;
      if (sinceDays !== null) {
        if (!r.last_run_at) return false;
        const ageMs = Date.now() - new Date(r.last_run_at).getTime();
        if (ageMs > sinceDays * 86400000) return false;
      }
      return true;
    });
  }, [reports, domainTab, search, scheduleFilter, sharedFilter, sinceDays]);

  const allSelected = filtered.length > 0 && filtered.every(r => selectedIds.has(r.id));
  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map(r => r.id)));
    }
  };

  return (
    <RequireAccess>
      <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>

        {/* Page header */}
        <div className="nx-page-head">
          <div>
            <div className="nx-page-title">Reports</div>
            <div className="nx-page-sub">
              Manage saved reports with filters and one-click Excel export · {reports.length} total
            </div>
          </div>
          <div className="nx-page-actions">
            {selectedIds.size > 0 && (
              <button
                onClick={exportSelection}
                className="nx-btn"
                disabled={bulkExporting}
                style={{ background: 'var(--green-soft)', borderColor: 'var(--green-light)', color: 'var(--green-dark)' }}
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                  <polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
                </svg>
                {bulkExporting ? 'Exporting…' : `Export ${selectedIds.size} as Excel`}
              </button>
            )}
            <button onClick={load} className="nx-btn" title="Refresh">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M23 4v6h-6M1 20v-6h6"/>
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
              </svg>
              Refresh
            </button>
            <button
              onClick={() => setEditing('new')}
              className="nx-btn nx-btn-primary"
            >+ New Report</button>
          </div>
        </div>

        {/* Filter toolbar */}
        <div className="nx-card" style={{ padding: '12px 14px', marginBottom: 14 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            {/* Search */}
            <div style={{ position: 'relative', flex: '1 1 240px', minWidth: 200 }}>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"
                   style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}>
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search reports by name or description…"
                style={{
                  width: '100%', padding: '9px 12px 9px 34px', borderRadius: 20,
                  border: '1px solid var(--border)', background: 'var(--bg-secondary)',
                  fontSize: 13, fontFamily: 'var(--font)', outline: 'none',
                }}
              />
            </div>
            {/* Schedule filter */}
            <select
              value={scheduleFilter}
              onChange={e => setScheduleFilter(e.target.value as ScheduleFilter)}
              style={filterSelect}
            >
              <option value="all">All schedules</option>
              <option value="scheduled">Scheduled only</option>
              <option value="unscheduled">One-time only</option>
            </select>
            {/* Shared filter */}
            <select
              value={sharedFilter}
              onChange={e => setSharedFilter(e.target.value as SharedFilter)}
              style={filterSelect}
            >
              <option value="all">All visibility</option>
              <option value="shared">Shared with team</option>
              <option value="mine">My reports</option>
            </select>
            {/* Last-run filter */}
            <select
              value={sinceDays === null ? 'any' : String(sinceDays)}
              onChange={e => setSinceDays(e.target.value === 'any' ? null : Number(e.target.value))}
              style={filterSelect}
            >
              <option value="any">Any last-run</option>
              <option value="1">Run in last 24h</option>
              <option value="7">Run in last 7 days</option>
              <option value="30">Run in last 30 days</option>
            </select>
            {/* Clear filters */}
            {(search || scheduleFilter !== 'all' || sharedFilter !== 'all' || sinceDays !== null || domainTab !== 'all') && (
              <button
                onClick={() => { setSearch(''); setScheduleFilter('all'); setSharedFilter('all'); setSinceDays(null); setDomainTab('all'); }}
                className="nx-btn"
                style={{ padding: '8px 14px', fontSize: 12 }}
              >Clear</button>
            )}
            <div style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-muted)' }}>
              Showing <strong>{filtered.length}</strong> of {reports.length}
            </div>
          </div>
        </div>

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
                  <th style={{ padding: '10px 14px', width: 36 }}>
                    <input type="checkbox" checked={allSelected} onChange={toggleAll}
                      style={{ cursor: 'pointer', accentColor: 'var(--purple)' }} />
                  </th>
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
                  <tr key={r.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)', background: selectedIds.has(r.id) ? 'var(--purple-soft)' : undefined }}>
                    {/* Checkbox */}
                    <td style={{ padding: '14px 14px', textAlign: 'center' }}>
                      <input type="checkbox"
                        checked={selectedIds.has(r.id)}
                        onChange={() => toggleSel(r.id)}
                        style={{ cursor: 'pointer', accentColor: 'var(--purple)' }} />
                    </td>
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
                        <button onClick={() => setRunningReport(r)} style={actionBtn('var(--purple)', true)}>▶ Run</button>
                        <button
                          onClick={() => exportOne(r)}
                          disabled={exportingId === r.id}
                          style={actionBtn('var(--green-dark)')}
                          title="Export as Excel (.xlsx)"
                        >
                          {exportingId === r.id ? '…' : '⇩ Excel'}
                        </button>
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

const filterSelect: React.CSSProperties = {
  padding: '8px 12px',
  borderRadius: 8,
  border: '1px solid var(--border)',
  background: 'var(--bg)',
  fontSize: 12,
  fontFamily: 'var(--font)',
  fontWeight: 500,
  color: 'var(--text-primary)',
  cursor: 'pointer',
  outline: 'none',
};
// Reports v2 — dedicated management page (no dashboards section)

