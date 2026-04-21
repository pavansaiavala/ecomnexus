import { useState, useEffect, useCallback } from 'react';
import { Loader2, Search, X, Plus, AlertCircle, Users, ChevronDown, ChevronUp, Eye } from 'lucide-react';
import api from '../../services/api';
import type { Customer } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { useToast } from '../../contexts/ToastContext';
import { ChurnPredictionBadge } from '../../components/ui/AIBadge';
import CustomerDetailPanel from './CustomerDetailPanel';
import CreateCustomerModal from './CreateCustomerModal';

// ─── Constants ─────────────────────────────────────────────────────────────────

const RFM_CLASS: Record<string, string> = {
  CHAMPION: 'badge-pending',
  LOYAL:    'badge-delivered',
  AT_RISK:  'badge-cancelled',
  NEW:      'badge-confirmed',
  DORMANT:  'badge-processing',
};

const RFM_FILTER_TABS = [
  { value: 'all',      label: 'All' },
  { value: 'CHAMPION', label: 'Champions' },
  { value: 'LOYAL',    label: 'Loyal' },
  { value: 'NEW',      label: 'New' },
  { value: 'AT_RISK',  label: 'At Risk' },
  { value: 'DORMANT',  label: 'Dormant' },
];

const PAGE_TABS = [
  { value: 'list',     label: 'Customers' },
  { value: 'segments', label: 'Segments' },
] as const;

type PageTab = typeof PAGE_TABS[number]['value'];

const SEGMENT_FIELDS = [
  { value: 'order_count',             label: 'Order Count' },
  { value: 'last_order_days',         label: 'Days Since Last Order' },
  { value: 'lifetime_value_paise',    label: 'Lifetime Value (paise)' },
  { value: 'city',                    label: 'City' },
  { value: 'tag',                     label: 'Tag' },
];

const SEGMENT_OPERATORS = [
  { value: 'gt',  label: '>' },
  { value: 'lt',  label: '<' },
  { value: 'eq',  label: '=' },
  { value: 'in',  label: 'in (comma-sep)' },
];

interface ConditionRow {
  id: number;
  field: string;
  operator: string;
  value: string;
}

// ─── Segments Tab ──────────────────────────────────────────────────────────────

function SegmentsTab() {
  const [segments, setSegments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showBuilder, setShowBuilder] = useState(false);
  const [segmentName, setSegmentName] = useState('');
  const [conditions, setConditions] = useState<ConditionRow[]>([
    { id: 1, field: 'order_count', operator: 'gt', value: '' },
  ]);
  const [logic, setLogic] = useState<'AND' | 'OR'>('AND');
  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  const loadSegments = useCallback(() => {
    setLoading(true);
    api.customers.listSegments()
      .then((d: any) => setSegments(d.results || d || []))
      .catch(() => setSegments([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadSegments(); }, [loadSegments]);

  const addCondition = () => {
    setConditions(prev => [...prev, { id: Date.now(), field: 'order_count', operator: 'gt', value: '' }]);
  };

  const removeCondition = (id: number) => {
    setConditions(prev => prev.filter(c => c.id !== id));
  };

  const updateCondition = (id: number, key: keyof Omit<ConditionRow, 'id'>, val: string) => {
    setConditions(prev => prev.map(c => c.id === id ? { ...c, [key]: val } : c));
  };

  const buildPayload = () => ({
    name: segmentName.trim(),
    logic,
    conditions: conditions.map(c => ({
      field: c.field,
      operator: c.operator,
      value: c.value.trim(),
    })),
  });

  const handlePreview = async () => {
    setPreviewing(true);
    setPreviewCount(null);
    try {
      const res: any = await api.customers.previewSegment(buildPayload());
      setPreviewCount(res.count ?? res.member_count ?? 0);
    } catch {
      toastError('Preview failed');
    } finally {
      setPreviewing(false);
    }
  };

  const handleSave = async () => {
    if (!segmentName.trim()) { toastError('Segment name is required'); return; }
    if (conditions.some(c => !c.value.trim())) { toastError('All condition values are required'); return; }
    setSaving(true);
    try {
      await api.customers.createSegment(buildPayload());
      success('Segment saved');
      setShowBuilder(false);
      setSegmentName('');
      setConditions([{ id: 1, field: 'order_count', operator: 'gt', value: '' }]);
      setPreviewCount(null);
      loadSegments();
    } catch {
      toastError('Failed to save segment');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontSize: 14, fontWeight: 600 }}>Customer Segments</div>
        <button
          onClick={() => setShowBuilder(prev => !prev)}
          className="nx-btn nx-btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <Plus size={13} />
          New Segment
          {showBuilder ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      {/* Segment builder */}
      {showBuilder && (
        <div style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-light)', borderRadius: 12, padding: 20 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 14 }}>Build Segment</div>

          {/* Name */}
          <div style={{ marginBottom: 14 }}>
            <label className="nx-label">Segment Name *</label>
            <input
              value={segmentName}
              onChange={e => setSegmentName(e.target.value)}
              className="nx-input"
              placeholder="e.g. High-value at-risk customers"
              style={{ maxWidth: 400 }}
            />
          </div>

          {/* AND / OR toggle */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Match</span>
            {(['AND', 'OR'] as const).map(l => (
              <button
                key={l}
                onClick={() => setLogic(l)}
                className={`pill ${logic === l ? 'active' : ''}`}
              >
                {l}
              </button>
            ))}
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>conditions</span>
          </div>

          {/* Conditions */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
            {conditions.map((cond, idx) => (
              <div key={cond.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', minWidth: 20 }}>
                  {idx === 0 ? 'IF' : logic}
                </span>
                <select
                  value={cond.field}
                  onChange={e => updateCondition(cond.id, 'field', e.target.value)}
                  className="nx-input"
                  style={{ width: 'auto', flex: '1 1 150px' }}
                >
                  {SEGMENT_FIELDS.map(f => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>
                <select
                  value={cond.operator}
                  onChange={e => updateCondition(cond.id, 'operator', e.target.value)}
                  className="nx-input"
                  style={{ width: 'auto', flex: '0 0 120px' }}
                >
                  {SEGMENT_OPERATORS.map(o => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
                <input
                  value={cond.value}
                  onChange={e => updateCondition(cond.id, 'value', e.target.value)}
                  className="nx-input"
                  placeholder="value"
                  style={{ flex: '1 1 100px' }}
                />
                {conditions.length > 1 && (
                  <button onClick={() => removeCondition(cond.id)} className="icon-btn" style={{ color: 'var(--red)' }}>
                    <X size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>

          <button onClick={addCondition} className="nx-btn" style={{ marginBottom: 16, fontSize: 12 }}>
            + Add Condition
          </button>

          {/* Preview count */}
          {previewCount !== null && (
            <div style={{
              background: 'var(--purple-soft)',
              borderRadius: 8,
              padding: '10px 14px',
              marginBottom: 14,
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--purple-dark)',
            }}>
              Preview: {previewCount.toLocaleString('en-IN')} matching customer{previewCount !== 1 ? 's' : ''}
            </div>
          )}

          {/* Actions */}
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              onClick={handlePreview}
              disabled={previewing}
              className="nx-btn"
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              {previewing ? <Loader2 size={13} className="animate-spin" /> : <Eye size={13} />}
              Preview Count
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="nx-btn nx-btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: saving ? 0.7 : 1 }}
            >
              {saving && <Loader2 size={13} className="animate-spin" />}
              Save Segment
            </button>
            <button onClick={() => setShowBuilder(false)} className="nx-btn">Cancel</button>
          </div>
        </div>
      )}

      {/* Segments list */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}>
          <Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} />
        </div>
      ) : segments.length === 0 ? (
        <div className="nx-table-state">
          <Users size={28} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
          <div style={{ fontWeight: 600 }}>No segments yet</div>
          <div style={{ fontSize: 12, marginTop: 4 }}>Create a segment to group customers by behaviour</div>
        </div>
      ) : (
        <div className="nx-table-card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Conditions</th>
                <th>Members</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {segments.map((seg: any) => (
                <tr key={seg.id}>
                  <td style={{ fontWeight: 600 }}>{seg.name}</td>
                  <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                    {seg.condition_count ?? seg.conditions?.length ?? '—'}
                  </td>
                  <td style={{ fontWeight: 700 }}>
                    {(seg.member_count ?? seg.members_count ?? '—').toLocaleString
                      ? (seg.member_count ?? seg.members_count ?? 0).toLocaleString('en-IN')
                      : '—'}
                  </td>
                  <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                    {seg.created_at ? new Date(seg.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Churn Score Panel (inline — used inside customer list rows) ───────────────

function ChurnScorePanel({ customerId }: { customerId: string | number }) {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    api.zeron.submitTask({
      task_type: 'churn_prediction',
      input_json: { customer_id: String(customerId) },
    }).then(async (res: any) => {
      setTimeout(async () => {
        try {
          const task: any = await api.zeron.getTask(res.task_id);
          if (task.status === 'COMPLETED') setData(task.output_json);
        } catch { /* ignore */ }
      }, 1500);
    }).catch(() => {});
  }, [customerId]);

  if (!data) return null;

  const prob = data.churn_probability ?? 0;
  const color = prob >= 0.7 ? 'var(--red)' : prob >= 0.4 ? 'var(--lemon)' : 'var(--green)';
  const customerValue: 'high' | 'medium' | 'low' = prob >= 0.7 ? 'high' : prob >= 0.4 ? 'medium' : 'low';

  return (
    <div style={{ padding: 14, background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <ChurnPredictionBadge churnRisk={Math.round(prob * 100)} customerValue={customerValue} size="sm" />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: data.recommended_actions?.length ? 10 : 0 }}>
        <div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 2 }}>Churn Prob.</div>
          <div style={{ fontSize: 16, fontWeight: 700, color }}>{Math.round(prob * 100)}%</div>
        </div>
        {data.days_since_last_order != null && (
          <div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 2 }}>Days Inactive</div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{data.days_since_last_order}</div>
          </div>
        )}
        {data.tier_risk && (
          <div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 2 }}>Tier Risk</div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>{data.tier_risk}</div>
          </div>
        )}
      </div>
      {data.recommended_actions?.length > 0 && (
        <div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 6 }}>Retention Actions</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {data.recommended_actions.map((a: string, i: number) => (
              <div key={i} style={{ padding: '5px 10px', background: 'var(--bg)', border: '1px solid var(--border-light)', borderRadius: 5, fontSize: 11 }}>• {a}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Suppress unused-var warning — ChurnScorePanel is kept for future use in detail panel
void ChurnScorePanel;

// ─── Main Customers Page ───────────────────────────────────────────────────────

export default function Customers() {
  const [pageTab, setPageTab] = useState<PageTab>('list');

  // List state
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [segmentFilter, setSegmentFilter] = useState('all');

  // Panel / modal state
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const pageSize = 25;

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery), 350);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (debouncedQuery) params.search = debouncedQuery;
      if (segmentFilter !== 'all') params.rfm_segment = segmentFilter;
      const res: any = await api.customers.list(params);
      setCustomers(res.results || []);
      setTotalCount(res.count || 0);
    } catch (err: any) {
      setError(err?.message || 'Failed to load customers.');
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, segmentFilter, page]);

  useEffect(() => { fetchCustomers(); }, [fetchCustomers]);
  useEffect(() => { setPage(1); }, [debouncedQuery, segmentFilter]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const handleCustomerCreated = (created: any) => {
    fetchCustomers();
    setSelectedCustomer(created);
  };

  const handleCustomerUpdated = (updated: any) => {
    setCustomers(prev => prev.map(c => String(c.id) === String(updated.id) ? updated : c));
    setSelectedCustomer(updated);
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Page head */}
      <div className="nx-page-head">
        <div>
          <div className="nx-page-title">Customers</div>
          <div className="nx-page-sub">{totalCount.toLocaleString()} customers · live from backend</div>
        </div>
        <div className="nx-page-actions">
          <button onClick={() => setShowCreateModal(true)} className="nx-btn nx-btn-primary">
            <Plus size={14} /> New Customer
          </button>
        </div>
      </div>

      {/* Page-level tab bar (Customers | Segments) */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--border-light)', gap: 0 }}>
        {PAGE_TABS.map(t => (
          <button
            key={t.value}
            onClick={() => setPageTab(t.value)}
            style={{
              padding: '10px 18px',
              border: 'none',
              background: 'none',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              color: pageTab === t.value ? 'var(--purple-dark)' : 'var(--text-secondary)',
              borderBottom: `2px solid ${pageTab === t.value ? 'var(--purple)' : 'transparent'}`,
              marginBottom: -1,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ── Segments tab ── */}
      {pageTab === 'segments' && <SegmentsTab />}

      {/* ── Customer list tab ── */}
      {pageTab === 'list' && (
        <>
          {error && (
            <div className="nx-error-banner">
              <AlertCircle size={16} />
              <span>{error}</span>
              <button onClick={fetchCustomers} className="nx-pagination-btn" style={{ marginLeft: 'auto' }}>Retry</button>
            </div>
          )}

          {/* RFM filter pills + search */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div className="filter-pills" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {RFM_FILTER_TABS.map(s => (
                <button key={s.value} onClick={() => setSegmentFilter(s.value)}
                  className={`pill ${segmentFilter === s.value ? 'active' : ''}`}>
                  {s.label}
                </button>
              ))}
            </div>
            <div style={{ position: 'relative', width: 280 }}>
              <Search size={14} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search name, email, phone…"
                className="input"
                style={{ paddingLeft: 36 }}
              />
            </div>
          </div>

          {/* Customer table */}
          <div className="nx-table-card">
            <table className="data-table">
              <thead>
                <tr>
                  {['Customer', 'Contact', 'Orders', 'Total Spent', 'Loyalty', 'Segment'].map(h => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading && Array.from({ length: 6 }).map((_, i) => (
                  <tr key={`sk-${i}`}>
                    <td colSpan={6} style={{ padding: 0 }}>
                      <div className="nx-skeleton" style={{ height: 44, margin: '6px 16px' }} />
                    </td>
                  </tr>
                ))}
                {!loading && !error && customers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="nx-table-state">
                      <Users size={28} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
                      <div style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>No customers found</div>
                      <div style={{ fontSize: 12, marginTop: 4 }}>Try a different search or segment</div>
                    </td>
                  </tr>
                )}
                {!loading && customers.map(c => {
                  const cc = c as any;
                  const fullName = `${cc.first_name || ''} ${cc.last_name || ''}`.trim() || 'Customer';
                  const initials = fullName.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2);
                  const rfmClass = RFM_CLASS[cc.rfm_segment] || 'badge-pending';
                  return (
                    <tr key={c.id} onClick={() => setSelectedCustomer(c)} style={{ cursor: 'pointer' }}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{
                            width: 32, height: 32, borderRadius: '50%',
                            background: 'var(--grad-sun-veggie)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontWeight: 700, fontSize: 11, color: '#fff', flexShrink: 0,
                          }}>
                            {initials}
                          </div>
                          <span style={{ fontWeight: 600 }}>{fullName}</span>
                        </div>
                      </td>
                      <td>
                        <div style={{ fontSize: 13 }}>{cc.phone || '—'}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{cc.email || ''}</div>
                      </td>
                      <td style={{ fontWeight: 700 }}>{cc.total_orders || 0}</td>
                      <td className="amount">{formatCurrency(cc.total_spent || 0)}</td>
                      <td style={{ fontFamily: 'var(--mono)' }}>{(cc.loyalty_points || 0).toLocaleString('en-IN')}</td>
                      <td>
                        {cc.rfm_segment && (
                          <span className={`badge ${rfmClass}`}>
                            <span className="badge-dot" />{cc.rfm_segment.replace(/_/g, ' ')}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {totalCount > 0 && (
              <div className="nx-pagination">
                <span>{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalCount)} of {totalCount.toLocaleString()}</span>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <button className="nx-pagination-btn" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>← Prev</button>
                  <span style={{ padding: '0 10px', fontSize: 12 }}>{page} / {totalPages}</span>
                  <button className="nx-pagination-btn" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}>Next →</button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Customer detail panel */}
      {selectedCustomer && (
        <CustomerDetailPanel
          customer={selectedCustomer}
          onClose={() => setSelectedCustomer(null)}
          onUpdate={handleCustomerUpdated}
        />
      )}

      {/* Create customer modal */}
      {showCreateModal && (
        <CreateCustomerModal
          onClose={() => setShowCreateModal(false)}
          onCreated={handleCustomerCreated}
        />
      )}
    </div>
  );
}
