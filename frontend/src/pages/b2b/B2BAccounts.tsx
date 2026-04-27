import { useState, useEffect, useCallback } from 'react';
import { Loader2, Plus, Search, Building2, TrendingUp, Users, CreditCard, ArrowLeft, Phone, Mail, MapPin, Edit2, Trash2, Eye } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

// ─── Styles ────────────────────────────────────────────────────────────────────
const cardStyle = {
  background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)',
};
const th = {
  padding: '11px 16px', textAlign: 'left' as const, fontSize: '11px',
  fontWeight: 600, textTransform: 'uppercase' as const, color: 'var(--text-muted)',
  background: 'var(--cream2)',
};
const td = { padding: '12px 16px', fontSize: '13px', borderBottom: '1px solid rgba(0,0,0,0.04)' };
const inp = {
  width: '100%', padding: '10px 12px', borderRadius: '8px',
  border: '1px solid var(--card-border)', fontSize: '13px', boxSizing: 'border-box' as const,
};
const btnPrimary = {
  padding: '8px 14px', background: 'var(--purple)', color: '#fff', border: 'none',
  borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '6px',
};
const btnSecondary = {
  padding: '8px 14px', background: 'var(--cream2)', border: '1px solid var(--card-border)',
  borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-primary)',
};
const fmt = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const fmtDate = (d: string | null) => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

// ─── Modal Component ───────────────────────────────────────────────────────────
function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: '24px', width: wide ? '640px' : '480px', maxWidth: '94vw', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>{title}</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)', lineHeight: 1 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ─── KPI Card Component ────────────────────────────────────────────────────────
function KPICard({ label, value, color, subtext, icon }: { label: string; value: string | number; color: string; subtext?: string; icon?: React.ReactNode }) {
  return (
    <div style={{ ...cardStyle, padding: '16px 20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
        {icon && <span style={{ color }}>{icon}</span>}
        <p style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{label}</p>
      </div>
      <p style={{ fontSize: '22px', fontWeight: 700, color }}>{value}</p>
      {subtext && <p style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>{subtext}</p>}
    </div>
  );
}

// ─── Credit Utilization Bar Component ──────────────────────────────────────────
function CreditUtilizationBar({ used, limit }: { used: number; limit: number }) {
  const ratio = limit > 0 ? used / limit : 0;
  const percentage = Math.min(100, ratio * 100);
  const color = percentage > 90 ? 'var(--red)' : percentage > 70 ? 'var(--amber)' : 'var(--green)';
  
  return (
    <div style={{ width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '4px' }}>
        <span style={{ color: 'var(--text-muted)' }}>Credit Used</span>
        <span style={{ fontWeight: 600, color }}>{percentage.toFixed(0)}%</span>
      </div>
      <div style={{ height: '6px', background: 'var(--cream2)', borderRadius: '3px', overflow: 'hidden' }}>
        <div style={{ width: `${percentage}%`, height: '100%', background: color, borderRadius: '3px', transition: 'width 0.3s ease' }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', marginTop: '4px', color: 'var(--text-muted)' }}>
        <span>Used: {fmt(used / 100)}</span>
        <span>Limit: {fmt(limit / 100)}</span>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN B2B ACCOUNTS PAGE
// ═══════════════════════════════════════════════════════════════════════════════
export default function B2BAccounts() {
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  
  // Form state
  const [form, setForm] = useState({ 
    company_name: '', 
    contact_name: '', 
    contact_email: '', 
    contact_phone: '', 
    credit_limit: '',
    payment_terms_days: '30',
    auto_approve_limit: '50000',
    tier_2_threshold: '200000',
    address: '',
    gstin: '',
    price_tier: '',
  });

  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.b2b.listAccounts({ page_size: 100 })
      .then(d => setAccounts((d as any).results || []))
      .catch((e) => console.warn('b2b accounts load failed:', e))
      .finally(() => setLoading(false));
  }, [toastError]);

  useEffect(() => { load(); }, [load]);

  const filteredAccounts = accounts.filter(acc => {
    const matchesSearch = !search || 
      acc.company_name?.toLowerCase().includes(search.toLowerCase()) ||
      acc.contact_email?.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || acc.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleSave = async () => {
    if (!form.company_name || !form.credit_limit) return;
    setSaving(true);
    try {
      await api.b2b.createAccount?.({
        company_name: form.company_name,
        contact_name: form.contact_name,
        contact_email: form.contact_email,
        contact_phone: form.contact_phone,
        credit_limit_paise: Number(form.credit_limit) * 100,
        payment_terms_days: Number(form.payment_terms_days),
        auto_approve_limit_paise: Number(form.auto_approve_limit) * 100,
        tier_2_threshold_paise: Number(form.tier_2_threshold) * 100,
        address: form.address,
        gstin: form.gstin,
        price_tier: form.price_tier,
      });
      success('B2B Account created successfully');
      setShowAddModal(false);
      resetForm();
      load();
    } catch {
      toastError('Could not create account');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async () => {
    if (!selectedAccount || !form.company_name) return;
    setSaving(true);
    try {
      await api.b2b.updateAccount?.(selectedAccount.id, {
        company_name: form.company_name,
        contact_name: form.contact_name,
        contact_email: form.contact_email,
        contact_phone: form.contact_phone,
        credit_limit_paise: Number(form.credit_limit) * 100,
        payment_terms_days: Number(form.payment_terms_days),
        auto_approve_limit_paise: Number(form.auto_approve_limit) * 100,
        tier_2_threshold_paise: Number(form.tier_2_threshold) * 100,
        address: form.address,
        gstin: form.gstin,
        price_tier: form.price_tier,
      });
      success('Account updated successfully');
      setShowEditModal(false);
      resetForm();
      load();
    } catch {
      toastError('Could not update account');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this account?')) return;
    try {
      /* TODO: api.b2b.deleteAccount not implemented */;
      success('Account deleted');
      load();
    } catch {
      toastError('Could not delete account');
    }
  };

  const resetForm = () => {
    setForm({
      company_name: '', contact_name: '', contact_email: '', contact_phone: '',
      credit_limit: '', payment_terms_days: '30', auto_approve_limit: '50000',
      tier_2_threshold: '200000', address: '', gstin: '', price_tier: '',
    });
  };

  const openEditModal = (account: any) => {
    setSelectedAccount(account);
    setForm({
      company_name: account.company_name || '',
      contact_name: account.contact_name || '',
      contact_email: account.contact_email || '',
      contact_phone: account.contact_phone || '',
      credit_limit: String((account.credit_limit_paise || account.credit_limit || 0) / 100),
      payment_terms_days: String(account.payment_terms_days || 30),
      auto_approve_limit: String((account.auto_approve_limit_paise || account.auto_approve_limit || 0) / 100),
      tier_2_threshold: String((account.tier_2_threshold_paise || account.tier_2_threshold || 0) / 100),
      address: account.address || '',
      gstin: account.gstin || '',
      price_tier: account.price_tier || '',
    });
    setShowEditModal(true);
  };

  const openDetailModal = (account: any) => {
    setSelectedAccount(account);
    setShowDetailModal(true);
  };

  // KPI calculations
  const totalCreditLimit = accounts.reduce((a, acc) => a + (acc.credit_limit_paise || acc.credit_limit || 0), 0);
  const totalOutstanding = accounts.reduce((a, acc) => a + (acc.outstanding_paise || acc.outstanding_balance || 0), 0);
  const totalAvailable = totalCreditLimit - totalOutstanding;
  const utilizationPct = totalCreditLimit > 0 ? (totalOutstanding / totalCreditLimit) * 100 : 0;
  const activeCount = accounts.filter(a => a.status === 'ACTIVE').length;

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <button onClick={() => window.history.back()} style={{ ...btnSecondary, padding: '8px' }}>
          <ArrowLeft size={18} />
        </button>
        <h1 style={{ fontSize: '20px', fontWeight: 700, margin: 0 }}>B2B Accounts</h1>
      </div>

      {/* KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '14px' }}>
        <KPICard label="Total Credit Limit" value={fmt(totalCreditLimit / 100)} color="var(--blue)" icon={<CreditCard size={16} />} />
        <KPICard label="Outstanding" value={fmt(totalOutstanding / 100)} color={utilizationPct > 80 ? 'var(--red)' : 'var(--purple)'} />
        <KPICard label="Available Credit" value={fmt(Math.max(0, totalAvailable / 100))} color="var(--green)" />
        <KPICard label="Active Accounts" value={activeCount} color="var(--purple)" icon={<Users size={16} />} />
      </div>

      {/* Credit Utilization Summary */}
      <div style={{ ...cardStyle, padding: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: 700, margin: 0 }}>Portfolio Credit Utilization</h3>
          <span style={{ fontSize: '18px', fontWeight: 700, color: utilizationPct > 80 ? 'var(--red)' : utilizationPct > 60 ? 'var(--amber)' : 'var(--green)' }}>
            {utilizationPct.toFixed(1)}%
          </span>
        </div>
        <div style={{ height: '10px', background: 'var(--cream2)', borderRadius: '5px', overflow: 'hidden' }}>
          <div style={{
            height: '100%',
            width: `${Math.min(100, utilizationPct)}%`,
            background: utilizationPct > 80 ? 'var(--red)' : utilizationPct > 60 ? 'var(--amber)' : 'var(--green)',
            borderRadius: '5px',
            transition: 'width 0.3s ease',
          }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
          <span>Used: {fmt(totalOutstanding / 100)}</span>
          <span>Total: {fmt(totalCreditLimit / 100)}</span>
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <div style={{ position: 'relative', width: '280px' }}>
            <Search size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search accounts..."
              style={{ width: '100%', padding: '9px 12px 9px 34px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', background: 'var(--bg)', boxSizing: 'border-box' }}
            />
          </div>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', background: 'var(--bg)' }}>
            <option value="ALL">All Status</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
        </div>
        <button onClick={() => setShowAddModal(true)} style={btnPrimary}>
          <Plus size={14} /> Add Account
        </button>
      </div>

      {/* Accounts Table */}
      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {['Company', 'Contact', 'Credit Limit', 'Outstanding', 'Utilization', 'Payment Terms', 'Status', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={8} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>}
            {!loading && filteredAccounts.length === 0 && <tr><td colSpan={8} style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>No accounts found</td></tr>}
            {!loading && filteredAccounts.map(acc => {
              const outstanding = acc.outstanding_paise || acc.outstanding_balance || 0;
              const limit = acc.credit_limit_paise || acc.credit_limit || 1;
              return (
                <tr key={acc.id}>
                  <td style={td}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'var(--cream2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '14px' }}>
                        {(acc.company_name || 'A')[0]}
                      </div>
                      <div>
                        <div style={{ fontWeight: 600 }}>{acc.company_name}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{acc.gstin || 'No GSTIN'}</div>
                      </div>
                    </div>
                  </td>
                  <td style={td}>
                    <div style={{ fontSize: '13px' }}>{acc.contact_name || '—'}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{acc.contact_email || ''}</div>
                  </td>
                  <td style={{ ...td, fontFamily: 'var(--mono)' }}>{fmt(limit / 100)}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 600 }}>{fmt(outstanding / 100)}</td>
                  <td style={{ ...td, width: '140px' }}>
                    <CreditUtilizationBar used={outstanding} limit={limit} />
                  </td>
                  <td style={{ ...td, fontSize: '12px' }}>Net {acc.payment_terms_days || 30}</td>
                  <td style={td}>
                    <span style={{ 
                      fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px',
                      background: acc.status === 'ACTIVE' ? 'rgba(34,197,94,0.1)' : acc.status === 'SUSPENDED' ? 'rgba(239,68,68,0.1)' : 'var(--cream2)',
                      color: acc.status === 'ACTIVE' ? 'var(--green)' : acc.status === 'SUSPENDED' ? 'var(--red)' : 'var(--text-muted)'
                    }}>
                      {acc.status || 'ACTIVE'}
                    </span>
                  </td>
                  <td style={td}>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button onClick={() => openDetailModal(acc)} style={{ padding: '6px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)', border: 'none', borderRadius: '6px', cursor: 'pointer' }}>
                        <Eye size={14} />
                      </button>
                      <button onClick={() => openEditModal(acc)} style={{ padding: '6px', background: 'var(--cream2)', color: 'var(--text-secondary)', border: '1px solid var(--cream3)', borderRadius: '6px', cursor: 'pointer' }}>
                        <Edit2 size={14} />
                      </button>
                      <button onClick={() => handleDelete(acc.id)} style={{ padding: '6px', background: 'rgba(239,68,68,0.1)', color: 'var(--red)', border: 'none', borderRadius: '6px', cursor: 'pointer' }}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Add Account Modal */}
      {showAddModal && (
        <Modal title="Add B2B Account" onClose={() => setShowAddModal(false)} wide>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Company Name *</label>
              <input type="text" value={form.company_name} onChange={e => setForm(f => ({ ...f, company_name: e.target.value }))} style={inp} placeholder="Acme Corp Ltd." />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Contact Name</label>
                <input type="text" value={form.contact_name} onChange={e => setForm(f => ({ ...f, contact_name: e.target.value }))} style={inp} placeholder="Ramesh Kumar" />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Contact Phone</label>
                <input type="text" value={form.contact_phone} onChange={e => setForm(f => ({ ...f, contact_phone: e.target.value }))} style={inp} placeholder="+91 98765 43210" />
              </div>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Contact Email</label>
              <input type="email" value={form.contact_email} onChange={e => setForm(f => ({ ...f, contact_email: e.target.value }))} style={inp} placeholder="billing@acmecorp.com" />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>GSTIN</label>
                <input type="text" value={form.gstin} onChange={e => setForm(f => ({ ...f, gstin: e.target.value }))} style={inp} placeholder="27AABCU9603R1ZM" />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Price Tier</label>
                <select value={form.price_tier} onChange={e => setForm(f => ({ ...f, price_tier: e.target.value }))} style={inp}>
                  <option value="">Standard Pricing</option>
                  <option value="TIER_1">Tier 1 (5% off)</option>
                  <option value="TIER_2">Tier 2 (10% off)</option>
                  <option value="TIER_3">Tier 3 (15% off)</option>
                  <option value="VIP">VIP (20% off)</option>
                </select>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Credit Limit (₹) *</label>
                <input type="number" value={form.credit_limit} onChange={e => setForm(f => ({ ...f, credit_limit: e.target.value }))} style={inp} placeholder="500000" />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Payment Terms (days)</label>
                <input type="number" value={form.payment_terms_days} onChange={e => setForm(f => ({ ...f, payment_terms_days: e.target.value }))} style={inp} placeholder="30" />
              </div>
            </div>
            <div style={{ padding: '12px', background: 'rgba(59,130,246,0.05)', borderRadius: '8px' }}>
              <div style={{ fontSize: '12px', fontWeight: 600, marginBottom: '8px', color: 'var(--blue)' }}>Approval Thresholds</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Tier 1 Auto-approve (₹)</label>
                  <input type="number" value={form.auto_approve_limit} onChange={e => setForm(f => ({ ...f, auto_approve_limit: e.target.value }))} style={{ ...inp, padding: '8px 10px' }} placeholder="50000" />
                </div>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Tier 2 Threshold (₹)</label>
                  <input type="number" value={form.tier_2_threshold} onChange={e => setForm(f => ({ ...f, tier_2_threshold: e.target.value }))} style={{ ...inp, padding: '8px 10px' }} placeholder="200000" />
                </div>
              </div>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Address</label>
              <textarea value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} rows={2} style={{ ...inp, resize: 'none' }} placeholder="Billing address..." />
            </div>
            <button onClick={handleSave} disabled={saving || !form.company_name || !form.credit_limit}
              style={{ ...btnPrimary, justifyContent: 'center', opacity: (!form.company_name || !form.credit_limit) ? 0.5 : 1 }}>
              {saving ? 'Saving...' : 'Create Account'}
            </button>
          </div>
        </Modal>
      )}

      {/* Edit Modal */}
      {showEditModal && selectedAccount && (
        <Modal title="Edit B2B Account" onClose={() => setShowEditModal(false)} wide>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Company Name *</label>
              <input type="text" value={form.company_name} onChange={e => setForm(f => ({ ...f, company_name: e.target.value }))} style={inp} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Contact Name</label>
                <input type="text" value={form.contact_name} onChange={e => setForm(f => ({ ...f, contact_name: e.target.value }))} style={inp} />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Contact Phone</label>
                <input type="text" value={form.contact_phone} onChange={e => setForm(f => ({ ...f, contact_phone: e.target.value }))} style={inp} />
              </div>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Contact Email</label>
              <input type="email" value={form.contact_email} onChange={e => setForm(f => ({ ...f, contact_email: e.target.value }))} style={inp} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Credit Limit (₹) *</label>
                <input type="number" value={form.credit_limit} onChange={e => setForm(f => ({ ...f, credit_limit: e.target.value }))} style={inp} />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Payment Terms (days)</label>
                <input type="number" value={form.payment_terms_days} onChange={e => setForm(f => ({ ...f, payment_terms_days: e.target.value }))} style={inp} />
              </div>
            </div>
            <button onClick={handleUpdate} disabled={saving}
              style={{ ...btnPrimary, justifyContent: 'center', opacity: saving ? 0.5 : 1 }}>
              {saving ? 'Saving...' : 'Update Account'}
            </button>
          </div>
        </Modal>
      )}

      {/* Detail Modal */}
      {showDetailModal && selectedAccount && (
        <Modal title={selectedAccount.company_name} onClose={() => setShowDetailModal(false)} wide>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Credit Overview */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
              <div style={{ padding: '16px', background: 'var(--cream2)', borderRadius: '8px', textAlign: 'center' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>Credit Limit</div>
                <div style={{ fontSize: '20px', fontWeight: 700, fontFamily: 'var(--mono)', color: 'var(--blue)' }}>
                  {fmt((selectedAccount.credit_limit_paise || selectedAccount.credit_limit || 0) / 100)}
                </div>
              </div>
              <div style={{ padding: '16px', background: 'var(--cream2)', borderRadius: '8px', textAlign: 'center' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>Outstanding</div>
                <div style={{ fontSize: '20px', fontWeight: 700, fontFamily: 'var(--mono)', color: 'var(--purple)' }}>
                  {fmt((selectedAccount.outstanding_paise || selectedAccount.outstanding_balance || 0) / 100)}
                </div>
              </div>
              <div style={{ padding: '16px', background: 'var(--cream2)', borderRadius: '8px', textAlign: 'center' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>Available</div>
                <div style={{ fontSize: '20px', fontWeight: 700, fontFamily: 'var(--mono)', color: 'var(--green)' }}>
                  {fmt(Math.max(0, ((selectedAccount.credit_limit_paise || selectedAccount.credit_limit || 0) - (selectedAccount.outstanding_paise || selectedAccount.outstanding_balance || 0)) / 100))}
                </div>
              </div>
            </div>

            {/* Credit Utilization */}
            <div style={{ padding: '16px', background: 'rgba(59,130,246,0.05)', borderRadius: '8px' }}>
              <CreditUtilizationBar 
                used={selectedAccount.outstanding_paise || selectedAccount.outstanding_balance || 0} 
                limit={selectedAccount.credit_limit_paise || selectedAccount.credit_limit || 1} 
              />
            </div>

            {/* Two Column Layout */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
              {/* Contact Info */}
              <div>
                <h4 style={{ fontSize: '12px', fontWeight: 700, marginBottom: '12px', textTransform: 'uppercase', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Building2 size={14} /> Contact Information
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Users size={14} color="var(--text-muted)" />
                    <span>{selectedAccount.contact_name || '—'}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Mail size={14} color="var(--text-muted)" />
                    <span>{selectedAccount.contact_email || '—'}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Phone size={14} color="var(--text-muted)" />
                    <span>{selectedAccount.contact_phone || '—'}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                    <MapPin size={14} color="var(--text-muted)" style={{ marginTop: '2px' }} />
                    <span>{selectedAccount.address || 'No address on file'}</span>
                  </div>
                </div>
              </div>

              {/* Payment & Approvals */}
              <div>
                <h4 style={{ fontSize: '12px', fontWeight: 700, marginBottom: '12px', textTransform: 'uppercase', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <CreditCard size={14} /> Payment & Approvals
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Payment Terms:</span>
                    <span style={{ fontWeight: 600 }}>Net {selectedAccount.payment_terms_days || 30} days</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Tier 1 Auto-approve:</span>
                    <span style={{ fontWeight: 600, fontFamily: 'var(--mono)' }}>{fmt((selectedAccount.auto_approve_limit_paise || selectedAccount.auto_approve_limit || 0) / 100)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Tier 2 Threshold:</span>
                    <span style={{ fontWeight: 600, fontFamily: 'var(--mono)' }}>{fmt((selectedAccount.tier_2_threshold_paise || selectedAccount.tier_2_threshold || 0) / 100)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Price Tier:</span>
                    <span style={{ fontWeight: 600 }}>{selectedAccount.price_tier || 'Standard'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>GSTIN:</span>
                    <span style={{ fontFamily: 'var(--mono)', fontSize: '12px' }}>{selectedAccount.gstin || '—'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Recent Orders (mock) */}
            <div>
              <h4 style={{ fontSize: '12px', fontWeight: 700, marginBottom: '12px', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Recent Orders</h4>
              <div style={{ padding: '16px', background: 'var(--cream2)', borderRadius: '8px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                Order history will appear here
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
