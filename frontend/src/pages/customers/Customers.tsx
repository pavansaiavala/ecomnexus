import { useState, useEffect, useCallback } from 'react';
import { Loader2, Search, X, Plus, AlertCircle, Users } from 'lucide-react';
import api from '../../services/api';
import type { Customer, Order } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { useToast } from '../../contexts/ToastContext';
import { ChurnPredictionBadge } from '../../components/ui/AIBadge';

const RFM_CLASS: Record<string, string> = {
  CHAMPION: 'badge-pending',
  LOYAL:    'badge-delivered',
  AT_RISK:  'badge-cancelled',
  NEW:      'badge-confirmed',
  DORMANT:  'badge-processing',
};

const SEGMENT_TABS = [
  { value: 'all',       label: 'All' },
  { value: 'CHAMPION',  label: 'Champions' },
  { value: 'LOYAL',     label: 'Loyal' },
  { value: 'NEW',       label: 'New' },
  { value: 'AT_RISK',   label: 'At Risk' },
  { value: 'DORMANT',   label: 'Dormant' },
];

// ─── Create Customer Modal ─────────────────────────────────────────────────────
function CreateCustomerModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ first_name: '', last_name: '', email: '', phone: '' });
  const { success, error: toastError } = useToast();
  const setF = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = async () => {
    if (!form.first_name.trim()) { toastError('First name is required'); return; }
    setSaving(true);
    try {
      await api.customers.create(form);
      success('Customer created');
      onSaved();
      onClose();
    } catch { toastError('Failed to create customer'); }
    finally { setSaving(false); }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: '#fff', borderRadius: 'var(--radius)', padding: 24, width: 420, boxShadow: 'var(--shadow-lg)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700 }}>Create Customer</h3>
          <button onClick={onClose} className="icon-btn"><X size={14} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label className="nx-label">First Name *</label>
              <input value={form.first_name} onChange={e => setF('first_name', e.target.value)} className="nx-input" placeholder="Rahul" />
            </div>
            <div>
              <label className="nx-label">Last Name</label>
              <input value={form.last_name} onChange={e => setF('last_name', e.target.value)} className="nx-input" placeholder="Sharma" />
            </div>
          </div>
          <div>
            <label className="nx-label">Email</label>
            <input type="email" value={form.email} onChange={e => setF('email', e.target.value)} className="nx-input" placeholder="rahul@example.com" />
          </div>
          <div>
            <label className="nx-label">Phone</label>
            <input value={form.phone} onChange={e => setF('phone', e.target.value)} className="nx-input" placeholder="+91 98765 43210" />
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button onClick={handleSubmit} disabled={saving}
              className="nx-btn nx-btn-primary nx-btn-block"
              style={{ opacity: saving ? 0.6 : 1 }}>
              {saving && <Loader2 size={14} className="animate-spin" />}
              {saving ? 'Saving…' : 'Create Customer'}
            </button>
            <button onClick={onClose} className="nx-btn nx-btn-block">Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Churn Score Panel ────────────────────────────────────────────────────────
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

// ─── Customer Detail Panel ─────────────────────────────────────────────────────
function CustomerDetailPanel({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const [activeTab, setActiveTab] = useState<'overview' | 'orders' | 'addresses' | 'loyalty'>('overview');
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [addresses, setAddresses] = useState<any[]>([]);
  const [addressesLoading, setAddressesLoading] = useState(false);
  const [loyalty, setLoyalty] = useState<any>(null);
  const [loyaltyLoading, setLoyaltyLoading] = useState(false);
  const [loyaltyTxns, setLoyaltyTxns] = useState<any[]>([]);

  useEffect(() => {
    if (activeTab === 'orders') {
      setOrdersLoading(true);
      api.customers.getOrders(String(customer.id), { page_size: 10 })
        .then((d: any) => setOrders(d.results || []))
        .catch(() => {})
        .finally(() => setOrdersLoading(false));
    }
    if (activeTab === 'addresses') {
      setAddressesLoading(true);
      api.customers.listAddresses(String(customer.id))
        .then((d: any) => setAddresses(d.results || d || []))
        .catch(() => setAddresses((customer as any).addresses || []))
        .finally(() => setAddressesLoading(false));
    }
    if (activeTab === 'loyalty') {
      setLoyaltyLoading(true);
      Promise.all([
        api.engagement.getCustomerLoyalty({ customer: String(customer.id) } as any).catch(() => ({ results: [] })),
        api.customers.getLoyaltyBalance(String(customer.id)).catch(() => ({ transactions: [] })),
      ]).then(([loyaltyData, txnData]: any[]) => {
        const results = loyaltyData?.results || [];
        setLoyalty(results[0] || null);
        setLoyaltyTxns((txnData?.transactions || txnData?.results || []).slice(0, 10));
      }).finally(() => setLoyaltyLoading(false));
    }
  }, [activeTab, customer.id, customer]);

  const c = customer as any;
  const fullName = `${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Customer';
  const initials = fullName.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2);
  const rfmClass = RFM_CLASS[c.rfm_segment] || 'badge-pending';

  const TAB_LABELS: Record<string, string> = { overview: 'Overview', orders: 'Orders', addresses: 'Addresses', loyalty: 'Loyalty' };

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 49 }} onClick={onClose} />
      <div style={{ position: 'fixed', top: 0, right: 0, width: 480, height: '100vh', background: '#fff', zIndex: 50, overflowY: 'auto', display: 'flex', flexDirection: 'column', boxShadow: 'var(--shadow-lg)' }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border-light)', display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'linear-gradient(135deg, var(--purple), var(--blue))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 15, color: '#fff', flexShrink: 0 }}>
            {initials}
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
              <span style={{ fontWeight: 700, fontSize: 15 }}>{fullName}</span>
              {c.rfm_segment && <span className={`badge ${rfmClass}`}><span className="badge-dot" />{c.rfm_segment.replace(/_/g, ' ')}</span>}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.phone}{c.email ? ` · ${c.email}` : ''}</div>
          </div>
          <button onClick={onClose} className="icon-btn"><X size={16} /></button>
        </div>

        <div style={{ display: 'flex', borderBottom: '1px solid var(--border-light)', padding: '0 24px' }}>
          {(['overview', 'orders', 'addresses', 'loyalty'] as const).map(t => (
            <button key={t} onClick={() => setActiveTab(t)}
              style={{ padding: '12px 14px', border: 'none', background: 'none', fontSize: 13, fontWeight: 600, cursor: 'pointer',
                color: activeTab === t ? 'var(--purple-dark)' : 'var(--text-secondary)',
                borderBottom: `2px solid ${activeTab === t ? 'var(--purple)' : 'transparent'}` }}>
              {TAB_LABELS[t]}
            </button>
          ))}
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
          {activeTab === 'overview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <ChurnScorePanel customerId={customer.id} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {[
                  { label: 'Total Orders', value: c.total_orders || 0 },
                  { label: 'Total Spent', value: formatCurrency(c.total_spent || 0) },
                  { label: 'Avg Order Value', value: formatCurrency(c.total_orders ? (c.total_spent / c.total_orders) : 0) },
                  { label: 'Loyalty Points', value: `${(c.loyalty_points || 0).toLocaleString('en-IN')} pts` },
                  { label: 'Member Since', value: c.created_at ? new Date(c.created_at).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '—' },
                  { label: 'Last Order', value: c.last_order_at ? new Date(c.last_order_at).toLocaleDateString('en-IN') : '—' },
                ].map((s, i) => (
                  <div key={i} style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: 14 }}>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>{s.label}</div>
                    <div style={{ fontSize: 16, fontWeight: 700 }}>{s.value}</div>
                  </div>
                ))}
              </div>
              {c.tags?.length > 0 && (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 8 }}>Tags</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {c.tags.map((tag: string) => (
                      <span key={tag} className="pill">{tag}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'orders' && (
            <div>
              {ordersLoading ? (
                <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></div>
              ) : orders.length === 0 ? (
                <div className="nx-table-state">No orders yet</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {orders.map(o => (
                    <div key={o.id} style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: '12px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--purple-dark)' }}>{o.order_number}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{(o as any).placed_at ? new Date((o as any).placed_at).toLocaleDateString('en-IN') : '—'}</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{formatCurrency(o.grand_total || 0)}</div>
                        <span className={`badge ${o.status === 'DELIVERED' ? 'badge-delivered' : 'badge-confirmed'}`}>
                          <span className="badge-dot" />{o.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'addresses' && (
            <div>
              {addressesLoading ? (
                <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></div>
              ) : addresses.length === 0 ? (
                <div className="nx-table-state">No addresses saved</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {addresses.map((addr: any, i: number) => (
                    <div key={addr.id || i} style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: 14 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                        <span style={{ fontWeight: 700, fontSize: 13 }}>{addr.label || 'Address'}</span>
                        {addr.is_default && <span className="badge badge-delivered"><span className="badge-dot" />DEFAULT</span>}
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                        {addr.name && <div style={{ fontWeight: 600 }}>{addr.name}</div>}
                        <div>{[addr.address_line_1 || addr.line1, addr.address_line_2 || addr.line2, addr.city, addr.state, addr.pincode].filter(Boolean).join(', ')}</div>
                        {addr.phone && <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>{addr.phone}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'loyalty' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {loyaltyLoading ? (
                <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></div>
              ) : (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div style={{ background: 'var(--purple-soft)', borderRadius: 10, padding: 14 }}>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Points Balance</div>
                      <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--purple-dark)' }}>{((loyalty?.points_balance ?? c.loyalty_points) || 0).toLocaleString('en-IN')}</div>
                    </div>
                    <div style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: 14 }}>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Current Tier</div>
                      <div style={{ fontSize: 16, fontWeight: 700 }}>{loyalty?.tier_name || c.loyalty_tier || '—'}</div>
                    </div>
                  </div>
                  {(loyalty?.next_tier_threshold || loyalty?.points_to_next_tier !== undefined) && (
                    <div style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: 14 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                        <span style={{ fontSize: 12, fontWeight: 600 }}>Progress to {loyalty?.next_tier_name || 'Next Tier'}</span>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{loyalty?.points_to_next_tier || 0} pts needed</span>
                      </div>
                      <div className="progress-bar">
                        <div className="progress-fill" style={{
                          background: 'linear-gradient(90deg, var(--purple), var(--blue))',
                          width: `${Math.min(100, loyalty?.tier_progress_pct || 0)}%`,
                        }} />
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>{loyalty?.tier_progress_pct || 0}% complete</div>
                    </div>
                  )}
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 10 }}>Recent Transactions</div>
                    {loyaltyTxns.length === 0 ? (
                      <div className="nx-table-state">No point transactions yet</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {loyaltyTxns.map((txn: any, i: number) => (
                          <div key={txn.id || i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: 'var(--bg-secondary)', borderRadius: 8 }}>
                            <div>
                              <div style={{ fontSize: 12, fontWeight: 600 }}>{txn.description || txn.transaction_type || 'Points'}</div>
                              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{txn.created_at ? new Date(txn.created_at).toLocaleDateString('en-IN') : '—'}</div>
                            </div>
                            <span style={{ fontWeight: 700, fontSize: 13, color: (txn.points || 0) > 0 ? 'var(--green-dark)' : 'var(--red-dark)' }}>
                              {(txn.points || 0) > 0 ? '+' : ''}{txn.points || 0}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

// ─── Main Customers Page ───────────────────────────────────────────────────────
export default function Customers() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [segmentFilter, setSegmentFilter] = useState('all');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const pageSize = 25;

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
    } finally { setLoading(false); }
  }, [debouncedQuery, segmentFilter, page]);

  useEffect(() => { fetchCustomers(); }, [fetchCustomers]);
  useEffect(() => { setPage(1); }, [debouncedQuery, segmentFilter]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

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

      {error && (
        <div className="nx-error-banner">
          <AlertCircle size={16} />
          <span>{error}</span>
          <button onClick={fetchCustomers} className="nx-pagination-btn" style={{ marginLeft: 'auto' }}>Retry</button>
        </div>
      )}

      {/* Segment pills + search */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div className="filter-pills" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {SEGMENT_TABS.map(s => (
            <button key={s.value} onClick={() => setSegmentFilter(s.value)}
              className={`pill ${segmentFilter === s.value ? 'active' : ''}`}>
              {s.label}
            </button>
          ))}
        </div>
        <div style={{ position: 'relative', width: 280 }}>
          <Search size={14} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search name, email, phone…" className="input" />
        </div>
      </div>

      {/* Customer table */}
      <div className="nx-table-card">
        <table className="data-table">
          <thead>
            <tr>
              {['Customer', 'Contact', 'Orders', 'Total Spent', 'Loyalty', 'Segment'].map(h => <th key={h}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {loading && Array.from({ length: 6 }).map((_, i) => (
              <tr key={`sk-${i}`}><td colSpan={6} style={{ padding: 0 }}>
                <div className="nx-skeleton" style={{ height: 44, margin: '6px 16px' }} />
              </td></tr>
            ))}
            {!loading && !error && customers.length === 0 && (
              <tr><td colSpan={6} className="nx-table-state">
                <Users size={28} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
                <div style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>No customers found</div>
                <div style={{ fontSize: 12, marginTop: 4 }}>Try a different search or segment</div>
              </td></tr>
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
                      <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'linear-gradient(135deg, var(--purple), var(--blue))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 11, color: '#fff', flexShrink: 0 }}>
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

      {selectedCustomer && <CustomerDetailPanel customer={selectedCustomer} onClose={() => setSelectedCustomer(null)} />}
      {showCreateModal && <CreateCustomerModal onClose={() => setShowCreateModal(false)} onSaved={fetchCustomers} />}
    </div>
  );
}
