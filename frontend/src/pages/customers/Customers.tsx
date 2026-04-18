import { useState, useEffect, useCallback } from 'react';
import { Loader2, Search, X, Plus } from 'lucide-react';
import api from '../../services/api';
import type { Customer, Order } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { useToast } from '../../contexts/ToastContext';
import { ChurnPredictionBadge } from '../../components/ui/AIBadge';

const cardStyle = { background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)' };
const th = { padding: '10px 16px', textAlign: 'left' as const, fontSize: '11px', fontWeight: 600, textTransform: 'uppercase' as const, color: 'var(--text-muted)', background: 'var(--cream2)' };
const td = { padding: '11px 16px', fontSize: '13px', borderBottom: '1px solid rgba(0,0,0,0.04)' };


const RFM_COLORS: Record<string, { bg: string; color: string }> = {
  CHAMPION: { bg: 'rgba(255,107,53,0.1)', color: 'var(--orange)' },
  LOYAL: { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' },
  AT_RISK: { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' },
  NEW: { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
  DORMANT: { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' },
};

// ─── Create Customer Modal ─────────────────────────────────────────────────────
function CreateCustomerModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ first_name: '', last_name: '', email: '', phone: '' });
  const { success, error: toastError } = useToast();
  const inp = { width: '100%', padding: '9px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', fontSize: '13px', boxSizing: 'border-box' as const };
  const setF = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = async () => {
    if (!form.first_name.trim()) { toastError('First name is required'); return; }
    setSaving(true);
    try {
      await (api.customers as any).createCustomer(form);
      success('Customer created');
      onSaved();
      onClose();
    } catch { toastError('Failed to create customer'); }
    finally { setSaving(false); }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: '#fff', borderRadius: 'var(--radius)', padding: '24px', width: '420px', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Create Customer</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>First Name *</label>
              <input value={form.first_name} onChange={e => setF('first_name', e.target.value)} style={inp} placeholder="Rahul" />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Last Name</label>
              <input value={form.last_name} onChange={e => setF('last_name', e.target.value)} style={inp} placeholder="Sharma" />
            </div>
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Email</label>
            <input type="email" value={form.email} onChange={e => setF('email', e.target.value)} style={inp} placeholder="rahul@example.com" />
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Phone</label>
            <input value={form.phone} onChange={e => setF('phone', e.target.value)} style={inp} placeholder="+91 98765 43210" />
          </div>
          <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
            <button onClick={handleSubmit} disabled={saving} style={{ flex: 1, padding: '10px', background: 'var(--orange)', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
              {saving && <Loader2 size={14} className="animate-spin" />}{saving ? 'Saving…' : 'Create Customer'}
            </button>
            <button onClick={onClose} style={{ padding: '10px 16px', background: '#fff', border: '1px solid var(--card-border)', borderRadius: '8px', fontWeight: 600, cursor: 'pointer' }}>Cancel</button>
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
  const color = prob >= 0.7 ? 'var(--red)' : prob >= 0.4 ? 'var(--amber)' : 'var(--green)';
  const label = prob >= 0.7 ? 'High Risk' : prob >= 0.4 ? 'At Risk' : 'Healthy';
  const customerValue: 'high' | 'medium' | 'low' = prob >= 0.7 ? 'high' : prob >= 0.4 ? 'medium' : 'low';

  return (
    <div style={{ padding: '14px', background: '#fff', border: '1px solid var(--cream3)', borderRadius: '10px', marginBottom: '4px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
        <ChurnPredictionBadge churnRisk={Math.round(prob * 100)} customerValue={customerValue} size="sm" />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', marginBottom: data.recommended_actions?.length ? '10px' : '0' }}>
        <div>
          <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '2px' }}>Churn Prob.</div>
          <div style={{ fontSize: '16px', fontWeight: 700, color }}>{Math.round(prob * 100)}%</div>
        </div>
        {data.days_since_last_order != null && (
          <div>
            <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '2px' }}>Days Inactive</div>
            <div style={{ fontSize: '16px', fontWeight: 700 }}>{data.days_since_last_order}</div>
          </div>
        )}
        {data.tier_risk && (
          <div>
            <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '2px' }}>Tier Risk</div>
            <div style={{ fontSize: '13px', fontWeight: 700 }}>{data.tier_risk}</div>
          </div>
        )}
      </div>
      {data.recommended_actions?.length > 0 && (
        <div>
          <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '6px' }}>Retention Actions</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {data.recommended_actions.map((a: string, i: number) => (
              <div key={i} style={{ padding: '5px 10px', background: 'var(--cream)', borderRadius: '5px', fontSize: '11px' }}>• {a}</div>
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
      api.orders.list({ params: { customer: customer.id, page_size: 10 } })
        .then(d => setOrders(d.results || []))
        .catch(() => {})
        .finally(() => setOrdersLoading(false));
    }
    if (activeTab === 'addresses') {
      setAddressesLoading(true);
      (api as any).get?.(`/customer-addresses/?customer=${customer.id}`)
        .catch(() => {})
        .finally(() => setAddressesLoading(false));
      // use customers addresses from customer object as fallback
      setAddresses((customer as any).addresses || []);
      setAddressesLoading(false);
    }
    if (activeTab === 'loyalty') {
      setLoyaltyLoading(true);
      Promise.all([
        api.engagement.getCustomerLoyalty({ customer: customer.id } as any).catch(() => ({ results: [] })),
        api.engagement.getCustomerLoyalty({ customer: customer.id, transactions: true } as any).catch(() => ({ results: [] })),
      ]).then(([loyaltyData, txnData]) => {
        const results = (loyaltyData as any).results || [];
        setLoyalty(results[0] || null);
        setLoyaltyTxns(((txnData as any).results || []).slice(0, 10));
      }).finally(() => setLoyaltyLoading(false));
    }
  }, [activeTab, customer.id, customer]);

  const c = customer as any;
  const fullName = `${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Customer';
  const initials = fullName.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2);
  const rfmCfg = RFM_COLORS[c.rfm_segment] || { bg: 'var(--cream2)', color: 'var(--text-muted)' };

  const TAB_LABELS: Record<string, string> = { overview: 'Overview', orders: 'Orders', addresses: 'Addresses', loyalty: 'Loyalty' };

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 49 }} onClick={onClose} />
      <div style={{ position: 'fixed', top: 0, right: 0, width: '480px', height: '100vh', background: '#fff', zIndex: 50, overflowY: 'auto', display: 'flex', flexDirection: 'column', boxShadow: '-4px 0 32px rgba(0,0,0,0.12)', animation: 'slide-in-right 0.25s ease-out' }}>
        {/* Header */}
        <div style={{ padding: '20px 24px', borderBottom: '1px solid rgba(0,0,0,0.07)', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '44px', height: '44px', borderRadius: '50%', background: 'linear-gradient(135deg,#ff6b35,#f59e0b)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '15px', color: '#fff', flexShrink: 0 }}>
            {initials}
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '2px' }}>
              <span style={{ fontWeight: 700, fontSize: '15px' }}>{fullName}</span>
              {c.rfm_segment && <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '20px', background: rfmCfg.bg, color: rfmCfg.color }}>{c.rfm_segment.replace(/_/g, ' ')}</span>}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{c.phone}{c.email ? ` · ${c.email}` : ''}</div>
          </div>
          <button onClick={onClose} style={{ background: 'var(--cream2)', border: '1px solid var(--cream3)', borderRadius: '8px', padding: '6px', cursor: 'pointer', display: 'flex' }}><X size={16} style={{ color: 'var(--text-muted)' }} /></button>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', borderBottom: '1px solid rgba(0,0,0,0.07)', padding: '0 24px' }}>
          {(['overview', 'orders', 'addresses', 'loyalty'] as const).map(t => (
            <button key={t} onClick={() => setActiveTab(t)} style={{ padding: '12px 14px', border: 'none', background: 'none', fontSize: '13px', fontWeight: 600, cursor: 'pointer', color: activeTab === t ? 'var(--orange)' : 'var(--text-secondary)', borderBottom: `2px solid ${activeTab === t ? 'var(--orange)' : 'transparent'}` }}>
              {TAB_LABELS[t]}
            </button>
          ))}
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
          {activeTab === 'overview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <ChurnScorePanel customerId={customer.id} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                {[
                  { label: 'Total Orders', value: c.total_orders || 0 },
                  { label: 'Total Spent', value: formatCurrency(c.total_spent || 0) },
                  { label: 'Avg Order Value', value: formatCurrency(c.total_orders ? (c.total_spent / c.total_orders) : 0) },
                  { label: 'Loyalty Points', value: `${(c.loyalty_points || 0).toLocaleString('en-IN')} pts` },
                  { label: 'Member Since', value: c.created_at ? new Date(c.created_at).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '—' },
                  { label: 'Last Order', value: c.last_order_at ? new Date(c.last_order_at).toLocaleDateString('en-IN') : '—' },
                ].map((s, i) => (
                  <div key={i} style={{ background: 'var(--cream)', borderRadius: '10px', padding: '14px' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>{s.label}</div>
                    <div style={{ fontSize: '16px', fontWeight: 700 }}>{s.value}</div>
                  </div>
                ))}
              </div>
              {c.tags?.length > 0 && (
                <div>
                  <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '8px' }}>Tags</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {c.tags.map((tag: string) => (
                      <span key={tag} style={{ fontSize: '11px', padding: '3px 10px', borderRadius: '20px', background: 'var(--cream2)', color: 'var(--text-secondary)', fontWeight: 600 }}>{tag}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'orders' && (
            <div>
              {ordersLoading ? (
                <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--orange)' }} /></div>
              ) : orders.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>No orders yet</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {orders.map(o => (
                    <div key={o.id} style={{ background: 'var(--cream)', borderRadius: '10px', padding: '12px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontFamily: 'var(--mono)', fontSize: '12px', color: 'var(--orange)' }}>{o.order_number}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>{o.placed_at ? new Date(o.placed_at).toLocaleDateString('en-IN') : '—'}</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontWeight: 700, fontSize: '13px' }}>{formatCurrency(o.grand_total || 0)}</div>
                        <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '20px', background: o.status === 'DELIVERED' ? 'rgba(34,197,94,0.1)' : 'rgba(59,130,246,0.1)', color: o.status === 'DELIVERED' ? 'var(--green)' : 'var(--blue)' }}>{o.status}</span>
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
                <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--orange)' }} /></div>
              ) : addresses.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>No addresses saved</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {addresses.map((addr: any, i: number) => (
                    <div key={addr.id || i} style={{ background: 'var(--cream)', borderRadius: '10px', padding: '14px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                        <span style={{ fontWeight: 700, fontSize: '13px' }}>{addr.label || 'Address'}</span>
                        {addr.is_default && <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '20px', background: 'rgba(34,197,94,0.1)', color: 'var(--green)' }}>DEFAULT</span>}
                      </div>
                      <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                        {addr.name && <div style={{ fontWeight: 600 }}>{addr.name}</div>}
                        <div>{[addr.address_line_1 || addr.line1, addr.address_line_2 || addr.line2, addr.city, addr.state, addr.pincode].filter(Boolean).join(', ')}</div>
                        {addr.phone && <div style={{ color: 'var(--text-muted)', fontSize: '12px' }}>{addr.phone}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'loyalty' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {loyaltyLoading ? (
                <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--orange)' }} /></div>
              ) : (
                <>
                  {/* Points & Tier Summary */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div style={{ background: 'var(--cream)', borderRadius: '10px', padding: '14px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>Points Balance</div>
                      <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--orange)' }}>{((loyalty?.points_balance ?? c.loyalty_points) || 0).toLocaleString('en-IN')}</div>
                    </div>
                    <div style={{ background: 'var(--cream)', borderRadius: '10px', padding: '14px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>Current Tier</div>
                      <div style={{ fontSize: '16px', fontWeight: 700 }}>{loyalty?.tier_name || c.loyalty_tier || '—'}</div>
                    </div>
                  </div>

                  {/* Progress bar to next tier */}
                  {(loyalty?.next_tier_threshold || loyalty?.points_to_next_tier !== undefined) && (
                    <div style={{ background: 'var(--cream)', borderRadius: '10px', padding: '14px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600 }}>Progress to {loyalty?.next_tier_name || 'Next Tier'}</span>
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{loyalty?.points_to_next_tier || 0} pts needed</span>
                      </div>
                      <div style={{ height: '8px', background: 'rgba(0,0,0,0.08)', borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{
                          height: '100%',
                          borderRadius: '4px',
                          background: 'linear-gradient(90deg,var(--orange),#f59e0b)',
                          width: `${Math.min(100, loyalty?.tier_progress_pct || 0)}%`,
                          transition: 'width 0.5s ease',
                        }} />
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px' }}>{loyalty?.tier_progress_pct || 0}% complete</div>
                    </div>
                  )}

                  {/* Recent transactions */}
                  <div>
                    <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '10px' }}>Recent Transactions</div>
                    {loyaltyTxns.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)', fontSize: '13px' }}>No point transactions yet</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {loyaltyTxns.map((txn: any, i: number) => (
                          <div key={txn.id || i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: 'var(--cream)', borderRadius: '8px' }}>
                            <div>
                              <div style={{ fontSize: '12px', fontWeight: 600 }}>{txn.description || txn.transaction_type || 'Points'}</div>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{txn.created_at ? new Date(txn.created_at).toLocaleDateString('en-IN') : '—'}</div>
                            </div>
                            <span style={{ fontWeight: 700, fontSize: '13px', color: (txn.points || 0) > 0 ? 'var(--green)' : 'var(--red)' }}>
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
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery), 350);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page_size: 50 };
      if (debouncedQuery) params.search = debouncedQuery;
      const res = await api.customers.list(params);
      setCustomers(res.results || []);
    } catch { } finally { setLoading(false); }
  }, [debouncedQuery]);

  useEffect(() => { fetchCustomers(); }, [fetchCustomers]);

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div style={{ position: 'relative', flex: 1, maxWidth: '320px' }}>
          <Search size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search customers..."
            style={{ width: '100%', padding: '9px 12px 9px 34px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', background: '#fff', boxSizing: 'border-box' }} />
        </div>
        <button onClick={() => setShowCreateModal(true)}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 16px', background: 'var(--orange)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', marginLeft: 'auto' }}>
          <Plus size={14} /> Create Customer
        </button>
      </div>

      <div style={{ ...cardStyle, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>{['Customer', 'Contact', 'Orders', 'Total Spent', 'Loyalty', 'Segment'].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {loading && <tr><td colSpan={6} style={{ textAlign: 'center', padding: '60px' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} /></td></tr>}
            {!loading && customers.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>No customers found</td></tr>}
            {!loading && customers.map(c => {
              const cc = c as any;
              const fullName = `${cc.first_name || ''} ${cc.last_name || ''}`.trim() || 'Customer';
              const initials = fullName.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2);
              const rfmCfg = RFM_COLORS[cc.rfm_segment] || { bg: 'var(--cream2)', color: 'var(--text-muted)' };
              return (
                <tr key={c.id} onClick={() => setSelectedCustomer(c)} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)', cursor: 'pointer' }}
                  onMouseEnter={e => { e.currentTarget.style.background = 'rgba(0,0,0,0.015)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                  <td style={td}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'linear-gradient(135deg,#ff6b35,#f59e0b)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '11px', color: '#fff', flexShrink: 0 }}>{initials}</div>
                      <span style={{ fontWeight: 600 }}>{fullName}</span>
                    </div>
                  </td>
                  <td style={td}>
                    <div style={{ fontSize: '13px' }}>{cc.phone || '—'}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{cc.email || ''}</div>
                  </td>
                  <td style={{ ...td, fontWeight: 700 }}>{cc.total_orders || 0}</td>
                  <td style={{ ...td, fontWeight: 700 }}>{formatCurrency(cc.total_spent || 0)}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono)' }}>{(cc.loyalty_points || 0).toLocaleString('en-IN')}</td>
                  <td style={td}>
                    {cc.rfm_segment && <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: rfmCfg.bg, color: rfmCfg.color }}>{cc.rfm_segment.replace(/_/g, ' ')}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {selectedCustomer && <CustomerDetailPanel customer={selectedCustomer} onClose={() => setSelectedCustomer(null)} />}
      {showCreateModal && <CreateCustomerModal onClose={() => setShowCreateModal(false)} onSaved={fetchCustomers} />}
    </div>
  );
}
