import { useState, useEffect, useCallback } from 'react';
import {
  Loader2, Plus, Building2, FileText, CheckCircle, Receipt,
  Users, TrendingUp, AlertCircle, Tag, Search, AlertTriangle, CreditCard,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

type B2BTab = 'accounts' | 'quotes' | 'approvals' | 'invoices' | 'price_tiers';
type QuoteStatus = 'DRAFT' | 'SENT' | 'ACCEPTED' | 'CONVERTED' | 'EXPIRED' | 'REJECTED';
type ApprovalLevel = 'TIER_1' | 'TIER_2';
type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
type InvoiceStatus = 'DRAFT' | 'SENT' | 'OVERDUE' | 'PAID' | 'PARTIAL' | 'CANCELLED';
type InvoiceFilter = 'ALL' | 'OVERDUE' | 'PAID' | 'PENDING';

const TABS = [
  { id: 'accounts' as B2BTab,    label: 'Accounts',    icon: <Building2 size={14} /> },
  { id: 'quotes' as B2BTab,      label: 'Quotes',      icon: <FileText size={14} /> },
  { id: 'approvals' as B2BTab,   label: 'Approvals',   icon: <CheckCircle size={14} /> },
  { id: 'invoices' as B2BTab,    label: 'Invoices',    icon: <Receipt size={14} /> },
  { id: 'price_tiers' as B2BTab, label: 'Price Tiers', icon: <Tag size={14} /> },
];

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
const btnPrimary: React.CSSProperties = {
  padding: '8px 14px', background: 'var(--purple)', color: '#fff', border: 'none',
  borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '6px',
};
const btnSecondary: React.CSSProperties = {
  padding: '8px 14px', background: 'var(--cream2)', border: '1px solid var(--card-border)',
  borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-primary)',
};

const fmt = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const fmtDate = (d: string | null) => d
  ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  : '—';

// ─── Color Configs ─────────────────────────────────────────────────────────────
const quoteStatusColors: Record<QuoteStatus, { bg: string; color: string }> = {
  DRAFT:    { bg: 'var(--cream2)', color: 'var(--text-muted)' },
  SENT:     { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
  ACCEPTED: { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' },
  CONVERTED:{ bg: 'rgba(200,64,10,0.1)', color: 'var(--purple)' },
  EXPIRED:  { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' },
  REJECTED: { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' },
};
const approvalStatusColors: Record<ApprovalStatus, { bg: string; color: string }> = {
  PENDING:  { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' },
  APPROVED: { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' },
  REJECTED: { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' },
};
const invoiceStatusColors: Record<InvoiceStatus, { bg: string; color: string }> = {
  DRAFT:     { bg: 'var(--cream2)', color: 'var(--text-muted)' },
  SENT:      { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
  OVERDUE:   { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' },
  PAID:      { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' },
  PARTIAL:   { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' },
  CANCELLED: { bg: 'var(--cream2)', color: 'var(--text-muted)' },
};

// ─── Shared Components ─────────────────────────────────────────────────────────
function Modal({ title, onClose, children, wide }: {
  title: string; onClose: () => void; children: React.ReactNode; wide?: boolean;
}) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: '24px', width: wide ? '720px' : '480px', maxWidth: '94vw', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>{title}</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)', lineHeight: 1 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function StatusBadge({ status, type }: { status: string; type: 'quote' | 'approval' | 'invoice' }) {
  let bg = 'var(--cream2)', color = 'var(--text-muted)';
  if (type === 'quote') {
    const c = quoteStatusColors[status as QuoteStatus]; if (c) { bg = c.bg; color = c.color; }
  } else if (type === 'approval') {
    const c = approvalStatusColors[status as ApprovalStatus]; if (c) { bg = c.bg; color = c.color; }
  } else {
    const c = invoiceStatusColors[status as InvoiceStatus]; if (c) { bg = c.bg; color = c.color; }
  }
  return (
    <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: bg, color, whiteSpace: 'nowrap' }}>
      {status}
    </span>
  );
}

function KPICard({ label, value, color, subtext, icon }: {
  label: string; value: string | number; color: string; subtext?: string; icon?: React.ReactNode;
}) {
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

// ═══════════════════════════════════════════════════════════════════════════════
// ACCOUNTS TAB
// ═══════════════════════════════════════════════════════════════════════════════
const AccountsTab = () => {
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    company_name: '', contact_name: '', contact_email: '', contact_phone: '',
    credit_limit: '', payment_terms_days: '30', auto_approve_limit: '50000',
    tier_2_threshold: '200000', gstin: '', address: '',
  });
  const [saving, setSaving] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<any | null>(null);
  const [priceTiers, setPriceTiers] = useState<any[]>([]);

  // P15-C: Credit limit update modal
  const [creditLimitTarget, setCreditLimitTarget] = useState<any | null>(null);
  const [newCreditLimit, setNewCreditLimit] = useState('');
  const [savingCreditLimit, setSavingCreditLimit] = useState(false);

  // P15-D: Payment terms edit state (inline in detail modal)
  const [editingPaymentTerms, setEditingPaymentTerms] = useState(false);
  const [ptForm, setPtForm] = useState({ net_days: '30', discount_pct: '', discount_days: '' });
  const [savingPt, setSavingPt] = useState(false);

  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.b2b.listAccounts()
      .then(d => setAccounts((d as any).results || []))
      .catch((e) => console.warn('b2b accounts load failed:', e))
      .finally(() => setLoading(false));
  }, [toastError]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    api.b2b.listPriceTiers().then(d => setPriceTiers((d as any).results || [])).catch(() => {});
  }, []);

  const handleSave = async () => {
    if (!form.company_name || !form.credit_limit) return;
    setSaving(true);
    try {
      await api.b2b.createAccount({
        company_name: form.company_name,
        contact_name: form.contact_name,
        contact_email: form.contact_email,
        contact_phone: form.contact_phone,
        credit_limit_paise: Number(form.credit_limit) * 100,
        payment_terms_days: Number(form.payment_terms_days),
        auto_approve_limit_paise: Number(form.auto_approve_limit) * 100,
        tier_2_threshold_paise: Number(form.tier_2_threshold) * 100,
        gstin: form.gstin,
        address: form.address,
      });
      success('B2B Account created');
      setShowModal(false);
      setForm({ company_name: '', contact_name: '', contact_email: '', contact_phone: '', credit_limit: '', payment_terms_days: '30', auto_approve_limit: '50000', tier_2_threshold: '200000', gstin: '', address: '' });
      load();
    } catch {
      toastError('Could not create account');
    } finally {
      setSaving(false);
    }
  };

  // P15-C: Update credit limit
  const handleUpdateCreditLimit = async () => {
    if (!creditLimitTarget || !newCreditLimit) return;
    setSavingCreditLimit(true);
    try {
      await api.b2b.updateAccount(creditLimitTarget.id, { credit_limit_paise: Number(newCreditLimit) * 100 });
      success('Credit limit updated');
      setCreditLimitTarget(null);
      setNewCreditLimit('');
      load();
    } catch {
      toastError('Could not update credit limit');
    } finally {
      setSavingCreditLimit(false);
    }
  };

  // P15-D: Save payment terms
  const handleSavePaymentTerms = async () => {
    if (!selectedAccount) return;
    setSavingPt(true);
    try {
      await api.b2b.updateAccount(selectedAccount.id, {
        payment_terms: {
          net_days: Number(ptForm.net_days),
          discount_pct: ptForm.discount_pct ? Number(ptForm.discount_pct) : null,
          discount_days: ptForm.discount_days ? Number(ptForm.discount_days) : null,
        },
      });
      success('Payment terms updated');
      setEditingPaymentTerms(false);
      load();
    } catch {
      toastError('Could not update payment terms');
    } finally {
      setSavingPt(false);
    }
  };

  const openAccountDetail = (acc: any) => {
    setSelectedAccount(acc);
    setEditingPaymentTerms(false);
    const pt = acc.payment_terms || {};
    setPtForm({
      net_days: String(pt.net_days ?? acc.payment_terms_days ?? 30),
      discount_pct: pt.discount_pct != null ? String(pt.discount_pct) : '',
      discount_days: pt.discount_days != null ? String(pt.discount_days) : '',
    });
  };

  const totalCreditLimit = accounts.reduce((a, acc) => a + (acc.credit_limit_paise || acc.credit_limit || 0), 0);
  const totalOutstanding = accounts.reduce((a, acc) => a + (acc.outstanding_paise || acc.outstanding_balance || 0), 0);
  const totalAvailable = totalCreditLimit - totalOutstanding;
  const utilizationPct = totalCreditLimit > 0 ? (totalOutstanding / totalCreditLimit) * 100 : 0;

  return (
    <>
      {/* KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '14px' }}>
        <KPICard label="Credit Limit" value={fmt(totalCreditLimit / 100)} color="var(--blue)" icon={<TrendingUp size={16} />} />
        <KPICard label="Outstanding" value={fmt(totalOutstanding / 100)} color={utilizationPct > 80 ? 'var(--red)' : 'var(--purple)'} />
        <KPICard label="Available" value={fmt(Math.max(0, totalAvailable / 100))} color="var(--green)" />
        <KPICard label="Active Accounts" value={accounts.filter(a => a.status !== 'SUSPENDED').length} color="var(--purple)" icon={<Users size={16} />} />
      </div>

      {/* Portfolio Utilization Bar */}
      <div style={{ ...cardStyle, padding: '16px 20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
          <span style={{ fontSize: '13px', fontWeight: 600 }}>Portfolio Credit Utilization</span>
          <span style={{ fontSize: '13px', fontWeight: 700, color: utilizationPct > 80 ? 'var(--red)' : utilizationPct > 60 ? 'var(--amber)' : 'var(--green)' }}>
            {utilizationPct.toFixed(1)}%
          </span>
        </div>
        <div style={{ height: '8px', background: 'var(--cream2)', borderRadius: '4px', overflow: 'hidden' }}>
          <div style={{
            height: '100%', width: `${Math.min(100, utilizationPct)}%`,
            background: utilizationPct > 80 ? 'var(--red)' : utilizationPct > 60 ? 'var(--amber)' : 'var(--green)',
            borderRadius: '4px', transition: 'width 0.3s ease',
          }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '11px', color: 'var(--text-muted)' }}>
          <span>Used: {fmt(totalOutstanding / 100)}</span>
          <span>Total: {fmt(totalCreditLimit / 100)}</span>
        </div>
      </div>

      {/* Action Bar */}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={() => setShowModal(true)} style={btnPrimary}>
          <Plus size={14} /> Create Account
        </button>
      </div>

      {/* Accounts Table */}
      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>{['Company', 'Contact', 'Credit Limit', 'Outstanding', 'Utilization', 'Payment Terms', 'Price Tier', 'Status', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={9} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>}
            {!loading && accounts.length === 0 && <tr><td colSpan={9} style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>No B2B accounts yet. Add your first account to get started.</td></tr>}
            {!loading && accounts.map(acc => {
              const outstanding = acc.outstanding_paise || acc.outstanding_balance || 0;
              const limit = acc.credit_limit_paise || acc.credit_limit || 1;
              const ratio = outstanding / limit;
              const isOverLimit = outstanding >= limit;
              const isNearLimit = !isOverLimit && outstanding >= limit * 0.8;
              const barColor = isOverLimit ? 'var(--red)' : isNearLimit ? 'var(--amber)' : 'var(--green)';
              const tier = priceTiers.find(t => t.id === acc.price_tier);
              return (
                <tr key={acc.id} style={{ cursor: 'pointer' }} onClick={() => openAccountDetail(acc)}>
                  <td style={{ ...td, fontWeight: 600 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div style={{ width: '30px', height: '30px', borderRadius: '50%', background: 'var(--cream2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '13px', flexShrink: 0 }}>
                        {(acc.company_name || 'A')[0]}
                      </div>
                      <div>
                        <div>{acc.company_name}</div>
                        {acc.gstin && <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 400 }}>{acc.gstin}</div>}
                      </div>
                    </div>
                  </td>
                  <td style={td}>
                    <div style={{ fontSize: '13px' }}>{acc.contact_name || '—'}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{acc.contact_email || ''}</div>
                  </td>
                  <td style={{ ...td, fontFamily: 'var(--mono)' }}>{fmt(limit / 100)}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 600 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ color: isOverLimit ? 'var(--red)' : isNearLimit ? 'var(--amber)' : 'inherit' }}>
                        {fmt(outstanding / 100)}
                      </span>
                      {isOverLimit && (
                        <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 5px', borderRadius: '4px', background: 'rgba(239,68,68,0.1)', color: 'var(--red)', whiteSpace: 'nowrap' }}>
                          Over Limit
                        </span>
                      )}
                      {isNearLimit && (
                        <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 5px', borderRadius: '4px', background: 'rgba(245,158,11,0.1)', color: 'var(--amber)', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '2px' }}>
                          <AlertTriangle size={9} /> Near Limit
                        </span>
                      )}
                    </div>
                  </td>
                  <td style={td}>
                    <div style={{ width: '80px' }}>
                      <div style={{ height: '6px', background: 'var(--cream2)', borderRadius: '3px' }}>
                        <div style={{ width: `${Math.min(100, ratio * 100)}%`, height: '100%', background: barColor, borderRadius: '3px' }} />
                      </div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>{(ratio * 100).toFixed(0)}%</div>
                    </div>
                  </td>
                  <td style={{ ...td, fontSize: '12px' }}>Net {acc.payment_terms?.net_days ?? acc.payment_terms_days ?? 30}</td>
                  <td style={td}>
                    {tier ? (
                      <span style={{ fontSize: '11px', padding: '2px 7px', background: 'rgba(200,64,10,0.1)', color: 'var(--purple)', borderRadius: '20px', fontWeight: 600 }}>
                        {tier.name}
                      </span>
                    ) : <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Standard</span>}
                  </td>
                  <td style={td}>
                    <span style={{
                      fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px',
                      background: acc.status === 'ACTIVE' ? 'rgba(34,197,94,0.1)' : acc.status === 'SUSPENDED' ? 'rgba(239,68,68,0.1)' : 'var(--cream2)',
                      color: acc.status === 'ACTIVE' ? 'var(--green)' : acc.status === 'SUSPENDED' ? 'var(--red)' : 'var(--text-muted)',
                    }}>
                      {acc.status || 'ACTIVE'}
                    </span>
                  </td>
                  <td style={td} onClick={e => e.stopPropagation()}>
                    <button
                      onClick={() => { setCreditLimitTarget(acc); setNewCreditLimit(String((limit / 100).toFixed(0))); }}
                      style={{ padding: '5px 10px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)', border: '1px solid rgba(59,130,246,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}
                    >
                      <CreditCard size={11} /> Update Limit
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* P15-C: Update Credit Limit Modal */}
      {creditLimitTarget && (
        <Modal title={`Update Credit Limit — ${creditLimitTarget.company_name}`} onClose={() => setCreditLimitTarget(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Current Limit</div>
              <div style={{ fontSize: '18px', fontWeight: 700, fontFamily: 'var(--mono)', color: 'var(--blue)' }}>
                {fmt((creditLimitTarget.credit_limit_paise || creditLimitTarget.credit_limit || 0) / 100)}
              </div>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>New Credit Limit (₹) *</label>
              <input
                type="number"
                value={newCreditLimit}
                onChange={e => setNewCreditLimit(e.target.value)}
                style={inp}
                placeholder="Enter new limit in rupees"
                min="0"
                autoFocus
              />
            </div>
            <button
              onClick={handleUpdateCreditLimit}
              disabled={savingCreditLimit || !newCreditLimit}
              style={{ ...btnPrimary, justifyContent: 'center', opacity: newCreditLimit ? 1 : 0.5 }}
            >
              {savingCreditLimit ? <Loader2 size={14} className="animate-spin" /> : <CreditCard size={14} />} Update Credit Limit
            </button>
          </div>
        </Modal>
      )}

      {/* Create Account Modal */}
      {showModal && (
        <Modal title="Create B2B Account" onClose={() => setShowModal(false)} wide>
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
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Contact Email</label>
                <input type="email" value={form.contact_email} onChange={e => setForm(f => ({ ...f, contact_email: e.target.value }))} style={inp} placeholder="billing@acmecorp.com" />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>GSTIN</label>
                <input type="text" value={form.gstin} onChange={e => setForm(f => ({ ...f, gstin: e.target.value }))} style={inp} placeholder="27AABCU9603R1ZM" />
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
                  <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Tier 1 Auto-approve limit (₹)</label>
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

      {/* Account Detail Panel — includes P15-D payment terms editor */}
      {selectedAccount && (
        <Modal title={selectedAccount.company_name} onClose={() => setSelectedAccount(null)} wide>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Credit KPI Row */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px' }}>
              <KPICard label="Credit Limit" value={fmt((selectedAccount.credit_limit_paise || selectedAccount.credit_limit || 0) / 100)} color="var(--blue)" />
              <KPICard label="Outstanding" value={fmt((selectedAccount.outstanding_paise || selectedAccount.outstanding_balance || 0) / 100)}
                color={(selectedAccount.outstanding_paise || 0) > (selectedAccount.credit_limit_paise || 0) * 0.8 ? 'var(--amber)' : 'var(--green)'} />
              <KPICard label="Available" value={fmt(Math.max(0, ((selectedAccount.credit_limit_paise || selectedAccount.credit_limit || 0) - (selectedAccount.outstanding_paise || selectedAccount.outstanding_balance || 0)) / 100))} color="var(--green)" />
              <KPICard label="Payment Terms" value={`Net ${selectedAccount.payment_terms?.net_days ?? selectedAccount.payment_terms_days ?? 30}`} color="var(--purple)" />
            </div>

            {/* Credit Utilization Bar */}
            <div style={{ marginTop: '4px' }}>
              <div style={{ height: '6px', background: 'var(--cream2)', borderRadius: '3px' }}>
                {(() => {
                  const outstanding = selectedAccount.outstanding_paise || selectedAccount.outstanding_balance || 0;
                  const limit = selectedAccount.credit_limit_paise || selectedAccount.credit_limit || 1;
                  const pct = Math.min(100, (outstanding / limit) * 100);
                  return (
                    <div style={{
                      height: '100%', width: `${pct}%`,
                      background: outstanding > limit ? 'var(--red)' : 'var(--purple)',
                      borderRadius: '3px', transition: 'width 0.3s ease',
                    }} />
                  );
                })()}
              </div>
            </div>

            {/* Details */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div>
                <h4 style={{ fontSize: '12px', fontWeight: 700, marginBottom: '8px', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Contact Information</h4>
                <div style={{ fontSize: '13px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div><strong>Name:</strong> {selectedAccount.contact_name || '—'}</div>
                  <div><strong>Email:</strong> {selectedAccount.contact_email || '—'}</div>
                  <div><strong>Phone:</strong> {selectedAccount.contact_phone || '—'}</div>
                  <div><strong>GSTIN:</strong> {selectedAccount.gstin || '—'}</div>
                  {selectedAccount.address && <div><strong>Address:</strong> {selectedAccount.address}</div>}
                </div>
              </div>
              <div>
                <h4 style={{ fontSize: '12px', fontWeight: 700, marginBottom: '8px', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Approvals</h4>
                <div style={{ fontSize: '13px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div><strong>Tier 1 Auto-approve:</strong> {fmt((selectedAccount.auto_approve_limit_paise || selectedAccount.auto_approve_limit || 0) / 100)}</div>
                  <div><strong>Tier 2 Threshold:</strong> {fmt((selectedAccount.tier_2_threshold_paise || selectedAccount.tier_2_threshold || 0) / 100)}</div>
                  <div><strong>Price Tier:</strong> {priceTiers.find(t => t.id === selectedAccount.price_tier)?.name || 'Standard'}</div>
                  <div><strong>Status:</strong> {selectedAccount.status || 'ACTIVE'}</div>
                </div>
              </div>
            </div>

            {/* P15-D: Payment Terms Section */}
            <div style={{ borderTop: '1px solid var(--card-border)', paddingTop: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                <h4 style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Payment Terms</h4>
                {!editingPaymentTerms && (
                  <button
                    onClick={() => setEditingPaymentTerms(true)}
                    style={{ padding: '4px 10px', background: 'var(--cream2)', border: '1px solid var(--card-border)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', color: 'var(--text-secondary)' }}
                  >
                    Edit
                  </button>
                )}
              </div>

              {!editingPaymentTerms ? (
                <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '13px' }}>
                  <div style={{ padding: '10px 14px', background: 'var(--cream2)', borderRadius: '8px', minWidth: '100px', textAlign: 'center' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px' }}>Net Days</div>
                    <div style={{ fontWeight: 700, fontSize: '16px' }}>{selectedAccount.payment_terms?.net_days ?? selectedAccount.payment_terms_days ?? 30}</div>
                  </div>
                  {(selectedAccount.payment_terms?.discount_pct != null) && (
                    <div style={{ padding: '10px 14px', background: 'rgba(34,197,94,0.07)', borderRadius: '8px', minWidth: '100px', textAlign: 'center' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px' }}>Early Discount</div>
                      <div style={{ fontWeight: 700, fontSize: '16px', color: 'var(--green)' }}>{selectedAccount.payment_terms.discount_pct}%</div>
                    </div>
                  )}
                  {(selectedAccount.payment_terms?.discount_days != null) && (
                    <div style={{ padding: '10px 14px', background: 'rgba(34,197,94,0.07)', borderRadius: '8px', minWidth: '100px', textAlign: 'center' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px' }}>Discount Days</div>
                      <div style={{ fontWeight: 700, fontSize: '16px', color: 'var(--green)' }}>{selectedAccount.payment_terms.discount_days}</div>
                    </div>
                  )}
                  {!selectedAccount.payment_terms?.discount_pct && (
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', alignSelf: 'center' }}>No early payment discount configured</div>
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Net Days *</label>
                      <select value={ptForm.net_days} onChange={e => setPtForm(f => ({ ...f, net_days: e.target.value }))} style={{ ...inp, padding: '8px 10px' }}>
                        {['15', '30', '45', '60', '90'].map(d => <option key={d} value={d}>{d} days</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Early Discount %</label>
                      <input type="number" min="0" max="100" step="0.1" value={ptForm.discount_pct} onChange={e => setPtForm(f => ({ ...f, discount_pct: e.target.value }))} style={{ ...inp, padding: '8px 10px' }} placeholder="e.g. 2" />
                    </div>
                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Discount Days</label>
                      <input type="number" min="0" value={ptForm.discount_days} onChange={e => setPtForm(f => ({ ...f, discount_days: e.target.value }))} style={{ ...inp, padding: '8px 10px' }} placeholder="e.g. 10" />
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button onClick={handleSavePaymentTerms} disabled={savingPt} style={{ ...btnPrimary, padding: '7px 14px' }}>
                      {savingPt ? <Loader2 size={13} className="animate-spin" /> : 'Save'}
                    </button>
                    <button onClick={() => setEditingPaymentTerms(false)} style={{ ...btnSecondary, padding: '7px 14px' }}>Cancel</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// QUOTES TAB — Quote Builder with B2B price tier support
// ═══════════════════════════════════════════════════════════════════════════════
type QuoteLineItem = {
  sku: string; product_name: string; quantity: string;
  unit_price: string; catalog_price_paise?: number;
};

function QuoteLineRow({ line, idx, priceTier, onUpdate, onRemove, showRemove }: {
  line: QuoteLineItem; idx: number; priceTier: any;
  onUpdate: (i: number, f: keyof QuoteLineItem, v: string) => void;
  onRemove: (i: number) => void; showRemove: boolean;
}) {
  const catalogPaise = line.catalog_price_paise ?? (Number(line.unit_price || 0) * 100);
  const b2bPricePaise = priceTier?.pricing?.[line.sku] ?? catalogPaise;
  const discountPct = catalogPaise > 0
    ? ((catalogPaise - b2bPricePaise) / catalogPaise * 100).toFixed(1)
    : '0';
  const lineTotal = b2bPricePaise * Number(line.quantity || 0);

  return (
    <tr style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
      <td style={{ padding: '8px', fontSize: '12px' }}>
        <input type="text" placeholder="SKU" value={line.sku}
          onChange={e => onUpdate(idx, 'sku', e.target.value)}
          style={{ ...inp, padding: '6px 8px', fontSize: '12px' }} />
      </td>
      <td style={{ padding: '8px', fontSize: '12px' }}>
        <input type="text" placeholder="Product name" value={line.product_name}
          onChange={e => onUpdate(idx, 'product_name', e.target.value)}
          style={{ ...inp, padding: '6px 8px', fontSize: '12px' }} />
      </td>
      <td style={{ padding: '8px', fontSize: '12px', fontFamily: 'var(--mono)' }}>
        {line.catalog_price_paise ? fmt(line.catalog_price_paise / 100) : (
          <input type="number" placeholder="Catalog ₹" value={line.unit_price}
            onChange={e => onUpdate(idx, 'unit_price', e.target.value)}
            style={{ ...inp, padding: '6px 8px', fontSize: '12px', width: '90px' }} />
        )}
      </td>
      <td style={{ padding: '8px', fontSize: '12px' }}>
        <span style={{ fontFamily: 'var(--mono)', color: 'var(--green)', fontWeight: 600 }}>
          {fmt(b2bPricePaise / 100)}
        </span>
        <div style={{ fontSize: '10px', color: 'var(--green)' }}>-{discountPct}%</div>
      </td>
      <td style={{ padding: '8px' }}>
        <input type="number" placeholder="Qty" value={line.quantity}
          onChange={e => onUpdate(idx, 'quantity', e.target.value)}
          style={{ ...inp, padding: '6px 8px', fontSize: '12px', width: '60px' }} />
      </td>
      <td style={{ padding: '8px', fontSize: '12px', fontFamily: 'var(--mono)', fontWeight: 600 }}>
        {fmt(lineTotal / 100)}
      </td>
      <td style={{ padding: '8px' }}>
        {showRemove && (
          <button onClick={() => onRemove(idx)} style={{ padding: '4px 7px', background: 'none', border: '1px solid var(--cream3)', borderRadius: '6px', cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
        )}
      </td>
    </tr>
  );
}

const QuotesTab = () => {
  const [quotes, setQuotes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [priceTiers, setPriceTiers] = useState<any[]>([]);
  const [form, setForm] = useState({ account_id: '', valid_days: '30', notes: '' });
  const [lineItems, setLineItems] = useState<QuoteLineItem[]>([{ sku: '', product_name: '', quantity: '', unit_price: '' }]);
  const [saving, setSaving] = useState(false);
  const [selectedQuote, setSelectedQuote] = useState<any | null>(null);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.b2b.listQuotes()
      .then(d => setQuotes((d as any).results || []))
      .catch((e) => console.warn('b2b quotes load failed:', e))
      .finally(() => setLoading(false));
  }, [toastError]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    api.b2b.getAccounts({ page_size: 100 }).then(d => setAccounts((d as any).results || [])).catch(() => {});
    api.b2b.listPriceTiers().then(d => setPriceTiers((d as any).results || [])).catch(() => {});
  }, []);

  const selectedAccount = accounts.find(a => a.id === form.account_id);
  const accountPriceTier = priceTiers.find(t => t.id === selectedAccount?.price_tier);

  // Compute b2b-priced total for the current line items
  const quoteTotal = lineItems.reduce((s, l) => {
    const catalogPaise = (l.catalog_price_paise ?? (Number(l.unit_price || 0) * 100));
    const b2bPricePaise = accountPriceTier?.pricing?.[l.sku] ?? catalogPaise;
    return s + b2bPricePaise * Number(l.quantity || 0);
  }, 0);

  const addLine = () => setLineItems(prev => [...prev, { sku: '', product_name: '', quantity: '', unit_price: '' }]);
  const removeLine = (i: number) => setLineItems(prev => prev.filter((_, idx) => idx !== i));
  const updateLine = (i: number, field: keyof QuoteLineItem, val: string) =>
    setLineItems(prev => prev.map((l, idx) => idx === i ? { ...l, [field]: val } : l));

  const handleSend = async (id: string) => {
    try { await api.b2b.sendQuote(id); success('Quote sent to customer'); load(); }
    catch { toastError('Could not send quote'); }
  };

  const handleConvert = async (id: string) => {
    if (!confirm('Convert this quote to an order?')) return;
    try {
      await api.b2b.convertQuoteToOrder(id);
      success('Order created from quote'); load();
    } catch { toastError('Conversion failed'); }
  };

  const handleSaveQuote = async () => {
    if (!form.account_id) return;
    setSaving(true);
    try {
      const quoteData = {
        account_id: form.account_id,
        valid_days: Number(form.valid_days),
        notes: form.notes,
        line_items: lineItems.filter(l => l.sku && l.quantity).map(l => {
          const catalogPaise = l.catalog_price_paise ?? (Number(l.unit_price || 0) * 100);
          const b2bPricePaise = accountPriceTier?.pricing?.[l.sku] ?? catalogPaise;
          return {
            sku: l.sku,
            product_name: l.product_name,
            quantity: Number(l.quantity),
            unit_price_paise: b2bPricePaise,
            catalog_price_paise: catalogPaise,
          };
        }),
      };
      const newQuote = await api.b2b.createQuote(quoteData) as any;

      // Check if approval is needed
      const account = accounts.find(a => a.id === form.account_id);
      if (account) {
        const needsApproval = quoteTotal > (account.auto_approve_limit_paise || account.auto_approve_limit || 0);
        if (needsApproval) {
          const tier2Threshold = account.tier_2_threshold_paise || account.tier_2_threshold || Infinity;
          const approverLevel: ApprovalLevel = quoteTotal > tier2Threshold ? 'TIER_2' : 'TIER_1';
          try {
            await api.b2b.createApproval?.({
              quote_id: newQuote?.id,
              approver_level: approverLevel,
            });
            success(`Quote created — submitted for ${approverLevel} approval`);
          } catch {
            success('Quote created (approval submission failed)');
          }
        } else {
          success('Quote created');
        }
      } else {
        success('Quote created');
      }

      setShowModal(false);
      setForm({ account_id: '', valid_days: '30', notes: '' });
      setLineItems([{ sku: '', product_name: '', quantity: '', unit_price: '' }]);
      load();
    } catch {
      toastError('Could not create quote');
    } finally {
      setSaving(false);
    }
  };

  const checkNeedsApproval = (quote: any) => {
    const account = accounts.find(a => a.id === quote.account_id);
    if (!account) return { needs: false, tier: null as ApprovalLevel | null };
    const total = quote.total_paise || quote.total_amount || 0;
    const tier2Threshold = account.tier_2_threshold_paise || account.tier_2_threshold || Infinity;
    if (total > tier2Threshold) return { needs: true, tier: 'TIER_2' as ApprovalLevel };
    const autoApprove = account.auto_approve_limit_paise || account.auto_approve_limit || 0;
    if (total > autoApprove) return { needs: true, tier: 'TIER_1' as ApprovalLevel };
    return { needs: false, tier: null };
  };

  const needsApprovalNow = selectedAccount
    ? quoteTotal > (selectedAccount.auto_approve_limit_paise || selectedAccount.auto_approve_limit || 0)
    : false;
  const tier2Threshold = selectedAccount?.tier_2_threshold_paise || selectedAccount?.tier_2_threshold || Infinity;
  const approverLevelNow: ApprovalLevel | null = needsApprovalNow
    ? (quoteTotal > tier2Threshold ? 'TIER_2' : 'TIER_1')
    : null;

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={() => setShowModal(true)} style={btnPrimary}>
          <Plus size={14} /> Create Quote
        </button>
      </div>

      {/* Quotes Table */}
      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>{['Quote #', 'Buyer Company', 'Created', 'Total', 'Status', 'Approval', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>}
            {!loading && quotes.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>No quotes yet</td></tr>}
            {!loading && quotes.map(q => {
              const approvalCheck = checkNeedsApproval(q);
              return (
                <tr key={q.id}>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--blue)' }}>{q.quote_number}</td>
                  <td style={{ ...td, fontWeight: 600 }}>{q.account_name || q.account?.company_name || '—'}</td>
                  <td style={{ ...td, fontSize: '12px', color: 'var(--text-secondary)' }}>{fmtDate(q.created_at)}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 600 }}>{fmt((q.total_paise || q.total_amount || 0) / 100)}</td>
                  <td style={td}><StatusBadge status={q.status} type="quote" /></td>
                  <td style={td}>
                    {approvalCheck.needs && q.status === 'DRAFT' && (
                      <span style={{ fontSize: '10px', padding: '2px 6px', background: 'rgba(245,158,11,0.1)', color: 'var(--amber)', borderRadius: '4px', fontWeight: 600 }}>
                        Needs {approvalCheck.tier}
                      </span>
                    )}
                  </td>
                  <td style={td}>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      {q.status === 'DRAFT' && (
                        <button onClick={() => handleSend(q.id)} style={{ padding: '5px 12px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)', border: '1px solid rgba(59,130,246,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>Send</button>
                      )}
                      {q.status === 'ACCEPTED' && (
                        <button onClick={() => handleConvert(q.id)} style={{ padding: '5px 12px', background: 'rgba(34,197,94,0.1)', color: 'var(--green)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>Convert to Order</button>
                      )}
                      <button onClick={() => setSelectedQuote(q)} style={{ padding: '5px 10px', background: 'var(--cream2)', color: 'var(--text-secondary)', border: '1px solid var(--cream3)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>View</button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Create Quote Modal with Quote Builder */}
      {showModal && (
        <Modal title="Create Quote" onClose={() => setShowModal(false)} wide>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Buyer Account *</label>
                <select value={form.account_id} onChange={e => setForm(f => ({ ...f, account_id: e.target.value }))} style={inp}>
                  <option value="">Select account...</option>
                  {accounts.map(a => <option key={a.id} value={a.id}>{a.company_name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Valid for (days)</label>
                <input type="number" value={form.valid_days} onChange={e => setForm(f => ({ ...f, valid_days: e.target.value }))} style={inp} />
              </div>
            </div>

            {/* Price tier info banner */}
            {accountPriceTier && (
              <div style={{ padding: '10px 14px', background: 'rgba(200,64,10,0.08)', border: '1px solid rgba(200,64,10,0.2)', borderRadius: '8px', fontSize: '12px', color: 'var(--purple)', fontWeight: 600 }}>
                <Tag size={12} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
                Price tier "{accountPriceTier.name}" applied — {accountPriceTier.discount_percent}% discount
              </div>
            )}

            {/* Line Items Builder */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <label style={{ fontSize: '12px', fontWeight: 600 }}>Quote Line Items</label>
                <button onClick={addLine} style={{ padding: '4px 10px', background: 'var(--cream2)', border: '1px solid var(--card-border)', borderRadius: '6px', fontSize: '11px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Plus size={11} /> Add Item
                </button>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                  <thead>
                    <tr style={{ background: 'var(--cream2)' }}>
                      {['SKU', 'Product', 'Catalog Price', 'B2B Price', 'Qty', 'Line Total', ''].map(h => (
                        <th key={h} style={{ padding: '8px', textAlign: 'left', fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {lineItems.map((l, i) => (
                      <QuoteLineRow
                        key={i} line={l} idx={i} priceTier={accountPriceTier}
                        onUpdate={updateLine} onRemove={removeLine} showRemove={lineItems.length > 1}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ textAlign: 'right', fontSize: '13px', fontWeight: 700, marginTop: '10px', padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                Quote Total (B2B): <span style={{ fontFamily: 'var(--mono)', color: 'var(--purple)', fontSize: '16px' }}>{fmt(quoteTotal / 100)}</span>
              </div>
              {needsApprovalNow && (
                <div style={{ padding: '8px 14px', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: '8px', fontSize: '12px', color: 'var(--amber)', fontWeight: 600, marginTop: '8px' }}>
                  <AlertCircle size={12} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
                  Total exceeds auto-approve limit — will be submitted for {approverLevelNow} approval
                </div>
              )}
            </div>

            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Notes</label>
              <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} style={{ ...inp, resize: 'none' }} placeholder="Terms, delivery instructions, etc..." />
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={handleSaveQuote} disabled={saving || !form.account_id}
                style={{ ...btnPrimary, flex: 1, justifyContent: 'center', opacity: !form.account_id ? 0.5 : 1 }}>
                {saving ? 'Creating...' : needsApprovalNow ? `Submit for ${approverLevelNow} Approval` : 'Create Quote'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Quote Detail Modal */}
      {selectedQuote && (
        <Modal title={`Quote ${selectedQuote.quote_number}`} onClose={() => setSelectedQuote(null)} wide>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
              <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Buyer</div>
                <div style={{ fontSize: '14px', fontWeight: 600 }}>{selectedQuote.account_name || selectedQuote.account?.company_name}</div>
              </div>
              <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Total (B2B)</div>
                <div style={{ fontSize: '16px', fontWeight: 700, fontFamily: 'var(--mono)', color: 'var(--purple)' }}>{fmt((selectedQuote.total_paise || selectedQuote.total_amount || 0) / 100)}</div>
              </div>
              <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Status</div>
                <StatusBadge status={selectedQuote.status} type="quote" />
              </div>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ background: 'var(--cream2)' }}>
                  {['SKU', 'Product', 'Qty', 'Catalog Price', 'B2B Price', 'Discount', 'Total'].map(h => (
                    <th key={h} style={{ padding: '10px 8px', textAlign: 'left', fontWeight: 600, color: 'var(--text-muted)', fontSize: '10px', textTransform: 'uppercase' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(selectedQuote.line_items || []).map((item: any, idx: number) => {
                  const catalogPaise = item.catalog_price_paise || item.catalog_price || 0;
                  const unitPaise = item.unit_price_paise || item.unit_price || 0;
                  const discount = catalogPaise > 0 ? ((catalogPaise - unitPaise) / catalogPaise * 100).toFixed(1) : '0';
                  return (
                    <tr key={idx} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                      <td style={{ padding: '10px 8px', fontFamily: 'var(--mono)', fontSize: '11px' }}>{item.sku}</td>
                      <td style={{ padding: '10px 8px' }}>{item.product_name}</td>
                      <td style={{ padding: '10px 8px' }}>{item.quantity}</td>
                      <td style={{ padding: '10px 8px', fontFamily: 'var(--mono)', color: 'var(--text-muted)', textDecoration: catalogPaise > unitPaise ? 'line-through' : 'none' }}>{fmt(catalogPaise / 100)}</td>
                      <td style={{ padding: '10px 8px', fontFamily: 'var(--mono)', color: 'var(--green)', fontWeight: 600 }}>{fmt(unitPaise / 100)}</td>
                      <td style={{ padding: '10px 8px' }}>
                        {Number(discount) > 0 && <span style={{ fontSize: '11px', color: 'var(--green)', fontWeight: 600 }}>-{discount}%</span>}
                      </td>
                      <td style={{ padding: '10px 8px', fontFamily: 'var(--mono)', fontWeight: 600 }}>{fmt((item.total_paise || item.total || item.quantity * unitPaise) / 100)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              {selectedQuote.status === 'DRAFT' && (
                <button onClick={() => { handleSend(selectedQuote.id); setSelectedQuote(null); }} style={btnPrimary}>
                  Send to Customer
                </button>
              )}
              {selectedQuote.status === 'ACCEPTED' && (
                <button onClick={() => { handleConvert(selectedQuote.id); setSelectedQuote(null); }} style={{ ...btnPrimary, background: 'var(--grad-sun-veggie)', color: '#fff' }}>
                  Convert to Order
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// APPROVALS TAB — Multi-level queue
// ═══════════════════════════════════════════════════════════════════════════════
const ApprovalsTab = () => {
  const [approvals, setApprovals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tierFilter, setTierFilter] = useState<'ALL' | ApprovalLevel>('ALL');
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.b2b.listApprovals()
      .then(d => setApprovals((d as any).results || []))
      .catch((e) => console.warn('b2b approvals load failed:', e))
      .finally(() => setLoading(false));
  }, [toastError]);

  useEffect(() => { load(); }, [load]);

  const handleApprove = async (id: string) => {
    setActionLoading(id);
    try { await api.b2b.approve(id); success('Approved'); load(); }
    catch { toastError('Approval failed'); }
    finally { setActionLoading(null); }
  };

  const handleReject = async () => {
    if (!rejectTarget || !rejectReason.trim()) return;
    setActionLoading(rejectTarget.id);
    try {
      await api.b2b.reject(rejectTarget.id, rejectReason);
      success('Rejected');
      setRejectTarget(null);
      setRejectReason('');
      load();
    } catch { toastError('Rejection failed'); }
    finally { setActionLoading(null); }
  };

  const getAge = (createdAt: string) => {
    if (!createdAt) return { label: '—', overdue: false };
    const hrs = Math.round((Date.now() - new Date(createdAt).getTime()) / 3600000);
    return { label: hrs < 24 ? `${hrs}h ago` : `${Math.round(hrs / 24)}d ago`, overdue: hrs > 24 };
  };

  const pendingApprovals = approvals.filter(a => a.status === 'PENDING');
  const tier1Pending = pendingApprovals.filter(a => a.approver_level === 'TIER_1');
  const tier2Pending = pendingApprovals.filter(a => a.approver_level === 'TIER_2');
  const filteredApprovals = tierFilter === 'ALL' ? approvals : approvals.filter(a => a.approver_level === tierFilter);

  return (
    <>
      {/* Pending Count Banner */}
      {pendingApprovals.length > 0 && (
        <div style={{ padding: '12px 16px', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertCircle size={16} style={{ color: 'var(--amber)', flexShrink: 0 }} />
          <span style={{ fontSize: '13px', color: 'var(--amber)', fontWeight: 600 }}>
            {pendingApprovals.length} pending approval{pendingApprovals.length > 1 ? 's' : ''} require attention
          </span>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
            {tier1Pending.length > 0 && (
              <span style={{ fontSize: '11px', padding: '3px 8px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)', borderRadius: '20px', fontWeight: 600 }}>{tier1Pending.length} Tier 1</span>
            )}
            {tier2Pending.length > 0 && (
              <span style={{ fontSize: '11px', padding: '3px 8px', background: 'rgba(200,64,10,0.1)', color: 'var(--purple)', borderRadius: '20px', fontWeight: 600 }}>{tier2Pending.length} Tier 2</span>
            )}
          </div>
        </div>
      )}

      {/* TIER_1 Pending Queue */}
      {(tierFilter === 'ALL' || tierFilter === 'TIER_1') && tier1Pending.length > 0 && (
        <div>
          <h3 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ padding: '3px 8px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)', borderRadius: '20px', fontSize: '11px' }}>TIER 1</span>
            Pending Queue
          </h3>
          <ApprovalQueue approvals={tier1Pending} onApprove={handleApprove} onReject={a => { setRejectTarget(a); setRejectReason(''); }} actionLoading={actionLoading} getAge={getAge} />
        </div>
      )}

      {/* TIER_2 Pending Queue */}
      {(tierFilter === 'ALL' || tierFilter === 'TIER_2') && tier2Pending.length > 0 && (
        <div>
          <h3 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ padding: '3px 8px', background: 'rgba(200,64,10,0.1)', color: 'var(--purple)', borderRadius: '20px', fontSize: '11px' }}>TIER 2</span>
            Pending Queue
          </h3>
          <ApprovalQueue approvals={tier2Pending} onApprove={handleApprove} onReject={a => { setRejectTarget(a); setRejectReason(''); }} actionLoading={actionLoading} getAge={getAge} />
        </div>
      )}

      {/* Tier Filter */}
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>Filter:</span>
        {(['ALL', 'TIER_1', 'TIER_2'] as const).map(tier => (
          <button key={tier} onClick={() => setTierFilter(tier)} style={{
            padding: '6px 12px', borderRadius: '6px', border: 'none', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
            background: tierFilter === tier ? 'var(--purple)' : 'var(--cream2)',
            color: tierFilter === tier ? '#fff' : 'var(--text-secondary)',
          }}>
            {tier === 'ALL' ? 'All' : tier.replace('_', ' ')}
          </button>
        ))}
      </div>

      {/* Full History Table */}
      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>{['Order/Quote #', 'Account', 'Amount', 'Approver Level', 'Status', 'Age', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>}
            {!loading && filteredApprovals.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>No approvals</td></tr>}
            {!loading && filteredApprovals.map(a => {
              const { label: ageLabel, overdue } = getAge(a.created_at);
              const isLoading = actionLoading === a.id;
              const isTier2 = a.approver_level === 'TIER_2';
              return (
                <tr key={a.id}>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--blue)' }}>{a.order_number || a.quote_number || a.reference || a.id?.slice(0, 8)}</td>
                  <td style={{ ...td, fontWeight: 600 }}>{a.account_name || a.company_name || '—'}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 600 }}>{fmt((a.amount || a.total_amount || a.total_paise || 0) / 100)}</td>
                  <td style={td}>
                    <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: isTier2 ? 'rgba(200,64,10,0.1)' : 'rgba(59,130,246,0.1)', color: isTier2 ? 'var(--purple)' : 'var(--blue)' }}>
                      {a.approver_level || 'TIER_1'}
                    </span>
                  </td>
                  <td style={td}><StatusBadge status={a.status} type="approval" /></td>
                  <td style={td}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{ageLabel}</span>
                      {overdue && <span style={{ fontSize: '9px', fontWeight: 700, padding: '2px 5px', borderRadius: '4px', background: 'rgba(239,68,68,0.1)', color: 'var(--red)' }}>LATE</span>}
                    </div>
                  </td>
                  <td style={td}>
                    {a.status === 'PENDING' && (
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button onClick={() => handleApprove(a.id)} disabled={isLoading}
                          style={{ padding: '5px 10px', background: 'rgba(34,197,94,0.1)', color: 'var(--green)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', opacity: isLoading ? 0.5 : 1 }}>
                          {isLoading ? '...' : 'Approve'}
                        </button>
                        <button onClick={() => { setRejectTarget(a); setRejectReason(''); }} disabled={isLoading}
                          style={{ padding: '5px 10px', background: 'rgba(239,68,68,0.1)', color: 'var(--red)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', opacity: isLoading ? 0.5 : 1 }}>
                          Reject
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Reject Modal */}
      {rejectTarget && (
        <Modal title="Reject Approval" onClose={() => setRejectTarget(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              {rejectTarget.order_number || rejectTarget.quote_number || rejectTarget.reference} &nbsp;·&nbsp; {fmt((rejectTarget.amount || rejectTarget.total_amount || 0) / 100)}
            </p>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Reason for Rejection *</label>
              <textarea value={rejectReason} onChange={e => setRejectReason(e.target.value)} rows={3}
                placeholder="Provide a reason..." style={{ ...inp, resize: 'vertical' }} />
            </div>
            <button onClick={handleReject} disabled={!rejectReason.trim() || actionLoading === rejectTarget?.id}
              style={{ padding: '10px 20px', background: 'var(--red)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', opacity: rejectReason.trim() ? 1 : 0.5 }}>
              Confirm Rejection
            </button>
          </div>
        </Modal>
      )}
    </>
  );
};

// Sub-component for approval queues
function ApprovalQueue({ approvals, onApprove, onReject, actionLoading, getAge }: {
  approvals: any[]; onApprove: (id: string) => void; onReject: (a: any) => void;
  actionLoading: string | null; getAge: (d: string) => { label: string; overdue: boolean };
}) {
  return (
    <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>{['Reference', 'Account', 'Amount', 'Age', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {approvals.map(a => {
            const { label: ageLabel, overdue } = getAge(a.created_at);
            const isLoading = actionLoading === a.id;
            return (
              <tr key={a.id}>
                <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--blue)' }}>{a.order_number || a.quote_number || a.reference || a.id?.slice(0, 8)}</td>
                <td style={{ ...td, fontWeight: 600 }}>{a.account_name || a.company_name || '—'}</td>
                <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 600 }}>{fmt((a.amount || a.total_amount || a.total_paise || 0) / 100)}</td>
                <td style={td}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{ageLabel}</span>
                    {overdue && <span style={{ fontSize: '9px', fontWeight: 700, padding: '2px 5px', borderRadius: '4px', background: 'rgba(239,68,68,0.1)', color: 'var(--red)' }}>LATE</span>}
                  </div>
                </td>
                <td style={td}>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button onClick={() => onApprove(a.id)} disabled={isLoading}
                      style={{ padding: '5px 10px', background: 'rgba(34,197,94,0.1)', color: 'var(--green)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', opacity: isLoading ? 0.5 : 1 }}>
                      {isLoading ? '...' : 'Approve'}
                    </button>
                    <button onClick={() => onReject(a)} disabled={isLoading}
                      style={{ padding: '5px 10px', background: 'rgba(239,68,68,0.1)', color: 'var(--red)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', opacity: isLoading ? 0.5 : 1 }}>
                      Reject
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// INVOICES TAB — Consolidated Invoicing with filters
// ═══════════════════════════════════════════════════════════════════════════════
const InvoicesTab = () => {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [invoiceFilter, setInvoiceFilter] = useState<InvoiceFilter>('ALL');
  const [payTarget, setPayTarget] = useState<any | null>(null);
  const [payForm, setPayForm] = useState({ amount_paid: '', payment_date: new Date().toISOString().split('T')[0], notes: '' });
  const [selectedInvoices, setSelectedInvoices] = useState<Set<string>>(new Set());
  const [consolidateTarget, setConsolidateTarget] = useState(false);
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.b2b.listInvoices()
      .then(d => setInvoices((d as any).results || []))
      .catch((e) => console.warn('b2b invoices load failed:', e))
      .finally(() => setLoading(false));
  }, [toastError]);

  useEffect(() => { load(); }, [load]);

  const filteredInvoices = invoices.filter(inv => {
    if (invoiceFilter === 'ALL') return true;
    if (invoiceFilter === 'OVERDUE') return inv.status === 'OVERDUE';
    if (invoiceFilter === 'PAID') return inv.status === 'PAID';
    if (invoiceFilter === 'PENDING') return ['SENT', 'PARTIAL', 'DRAFT'].includes(inv.status);
    return true;
  });

  const handlePayment = async () => {
    if (!payTarget || !payForm.amount_paid) return;
    setSaving(true);
    try {
      await api.b2b.recordPayment(payTarget.id, { ...payForm, amount_paid: Number(payForm.amount_paid) * 100 });
      success('Payment recorded');
      setPayTarget(null);
      load();
    } catch { toastError('Payment recording failed'); }
    finally { setSaving(false); }
  };

  const handleConsolidate = async () => {
    if (selectedInvoices.size < 2) { toastError('Select at least 2 invoices to consolidate'); return; }
    setSaving(true);
    try {
      await api.b2b.consolidateInvoices({ invoice_ids: Array.from(selectedInvoices) });
      success('Invoices consolidated into one');
      setConsolidateTarget(false);
      setSelectedInvoices(new Set());
      load();
    } catch { toastError('Consolidation failed'); }
    finally { setSaving(false); }
  };

  const toggleInvoice = (id: string) => {
    const next = new Set(selectedInvoices);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelectedInvoices(next);
  };

  const getDaysOverdue = (dueDate: string, status: string) => {
    if (status !== 'OVERDUE' || !dueDate) return null;
    const days = Math.round((Date.now() - new Date(dueDate).getTime()) / 86400000);
    return days > 0 ? days : null;
  };

  const overdueCount = invoices.filter(i => i.status === 'OVERDUE').length;
  const totalOutstanding = invoices
    .filter(i => ['SENT', 'OVERDUE', 'PARTIAL'].includes(i.status))
    .reduce((a, i) => a + (i.balance_due || i.total_amount || 0), 0);

  return (
    <>
      {overdueCount > 0 && (
        <div style={{ padding: '12px 16px', background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '8px', fontSize: '13px', color: 'var(--red)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertCircle size={16} />
          {overdueCount} overdue invoice{overdueCount > 1 ? 's' : ''} — immediate action required
        </div>
      )}

      {/* KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '14px' }}>
        <KPICard label="Total Invoices" value={invoices.length} color="var(--blue)" />
        <KPICard label="Outstanding" value={fmt(totalOutstanding / 100)} color={overdueCount > 0 ? 'var(--red)' : 'var(--purple)'} />
        <KPICard label="Overdue" value={overdueCount} color="var(--red)" />
      </div>

      {/* Filter & Actions Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: '6px' }}>
          {(['ALL', 'OVERDUE', 'PAID', 'PENDING'] as InvoiceFilter[]).map(f => (
            <button key={f} onClick={() => setInvoiceFilter(f)} style={{
              padding: '6px 14px', borderRadius: '6px', border: 'none', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
              background: invoiceFilter === f ? 'var(--purple)' : 'var(--cream2)',
              color: invoiceFilter === f ? '#fff' : 'var(--text-secondary)',
            }}>
              {f} {f === 'OVERDUE' && overdueCount > 0 ? `(${overdueCount})` : ''}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {selectedInvoices.size > 0 && (
            <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{selectedInvoices.size} selected</span>
          )}
          <button onClick={() => setConsolidateTarget(true)} disabled={selectedInvoices.size < 2}
            style={{ ...btnPrimary, opacity: selectedInvoices.size >= 2 ? 1 : 0.5 }}>
            <Plus size={14} /> Consolidate Selected
          </button>
        </div>
      </div>

      {/* Invoices Table */}
      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ ...th, width: '40px' }}>
                <input type="checkbox" onChange={e => setSelectedInvoices(e.target.checked ? new Set(invoices.map(i => i.id)) : new Set())} />
              </th>
              {['Invoice #', 'Company', 'Amount', 'Due Date', 'Days Overdue', 'Status', 'Action'].map(h => <th key={h} style={th}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={8} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>}
            {!loading && filteredInvoices.length === 0 && <tr><td colSpan={8} style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>No invoices</td></tr>}
            {!loading && filteredInvoices.map(inv => {
              const daysOD = getDaysOverdue(inv.due_date, inv.status);
              const isSelected = selectedInvoices.has(inv.id);
              return (
                <tr key={inv.id} style={{ background: isSelected ? 'rgba(200,64,10,0.03)' : 'transparent' }}>
                  <td style={{ ...td, textAlign: 'center' }}>
                    {!inv.is_consolidated && <input type="checkbox" checked={isSelected} onChange={() => toggleInvoice(inv.id)} />}
                  </td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--blue)' }}>
                    {inv.invoice_number}
                    {inv.is_consolidated && <span style={{ fontSize: '9px', marginLeft: '6px', padding: '2px 6px', background: 'rgba(200,64,10,0.1)', color: 'var(--purple)', borderRadius: '4px' }}>CONSOLIDATED</span>}
                  </td>
                  <td style={{ ...td, fontWeight: 600 }}>{inv.account_name || inv.company_name || '—'}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 600 }}>{fmt((inv.total_amount || 0) / 100)}</td>
                  <td style={{ ...td, fontSize: '12px' }}>{fmtDate(inv.due_date)}</td>
                  <td style={td}>
                    {daysOD
                      ? <span style={{ fontWeight: 700, color: 'var(--red)', fontSize: '13px' }}>{daysOD}d overdue</span>
                      : '—'}
                  </td>
                  <td style={td}><StatusBadge status={inv.status} type="invoice" /></td>
                  <td style={td}>
                    {['SENT', 'OVERDUE', 'PARTIAL'].includes(inv.status) && (
                      <button
                        onClick={() => { setPayTarget(inv); setPayForm({ amount_paid: '', payment_date: new Date().toISOString().split('T')[0], notes: '' }); }}
                        style={{ padding: '5px 10px', background: 'rgba(34,197,94,0.1)', color: 'var(--green)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>
                        Record Payment
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Record Payment Modal */}
      {payTarget && (
        <Modal title={`Record Payment — ${payTarget.invoice_number}`} onClose={() => setPayTarget(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ padding: '10px 12px', background: 'var(--cream2)', borderRadius: '8px', fontSize: '13px' }}>
              Outstanding: <strong style={{ fontFamily: 'var(--mono)' }}>{fmt((payTarget.balance_due || payTarget.total_amount || 0) / 100)}</strong>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Amount Paid (₹) *</label>
              <input type="number" value={payForm.amount_paid} onChange={e => setPayForm({ ...payForm, amount_paid: e.target.value })} style={inp} placeholder="0" />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Payment Date</label>
              <input type="date" value={payForm.payment_date} onChange={e => setPayForm({ ...payForm, payment_date: e.target.value })} style={inp} />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Notes</label>
              <textarea value={payForm.notes} onChange={e => setPayForm({ ...payForm, notes: e.target.value })} rows={2} style={{ ...inp, resize: 'none' }} placeholder="Reference, bank details..." />
            </div>
            <button onClick={handlePayment} disabled={!payForm.amount_paid || saving}
              style={{ ...btnPrimary, justifyContent: 'center', opacity: payForm.amount_paid ? 1 : 0.5 }}>
              {saving ? 'Recording...' : 'Record Payment'}
            </button>
          </div>
        </Modal>
      )}

      {/* Consolidate Modal */}
      {consolidateTarget && (
        <Modal title="Consolidate Invoices" onClose={() => setConsolidateTarget(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ padding: '12px', background: 'rgba(59,130,246,0.05)', borderRadius: '8px' }}>
              <div style={{ fontSize: '13px', marginBottom: '6px' }}>Selected: <strong>{selectedInvoices.size} invoices</strong></div>
              <div style={{ fontSize: '13px' }}>Combined Total: <strong style={{ fontFamily: 'var(--mono)' }}>
                {fmt(invoices.filter(i => selectedInvoices.has(i.id)).reduce((a, i) => a + (i.total_amount || 0), 0) / 100)}
              </strong></div>
            </div>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              This will combine the selected invoices into a single consolidated invoice for easier payment tracking.
            </p>
            <button onClick={handleConsolidate} disabled={saving} style={{ ...btnPrimary, justifyContent: 'center' }}>
              {saving ? 'Consolidating...' : 'Create Consolidated Invoice'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// PRICE TIERS TAB (NEW)
// ═══════════════════════════════════════════════════════════════════════════════
const PriceTiersTab = () => {
  const [tiers, setTiers] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editTier, setEditTier] = useState<any | null>(null);
  const [form, setForm] = useState({ name: '', discount_percent: '', description: '' });
  // Per-SKU override: [ { sku, price_paise } ]
  const [skuOverrides, setSkuOverrides] = useState<{ sku: string; price_paise: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.b2b.listPriceTiers().then(d => setTiers((d as any).results || [])),
      api.b2b.getAccounts({ page_size: 100 }).then(d => setAccounts((d as any).results || [])),
    ])
      .catch((e) => console.warn('b2b price tiers load failed:', e))
      .finally(() => setLoading(false));
  }, [toastError]);

  useEffect(() => { load(); }, [load]);

  const getAccountsForTier = (tierId: string) =>
    accounts.filter(a => a.price_tier === tierId).length;

  const handleSave = async () => {
    if (!form.name) return;
    setSaving(true);
    try {
      const pricing: Record<string, number> = {};
      skuOverrides.filter(o => o.sku && o.price_paise).forEach(o => {
        pricing[o.sku] = Number(o.price_paise) * 100;
      });
      const payload = {
        name: form.name,
        discount_percent: Number(form.discount_percent || 0),
        description: form.description,
        pricing,
      };
      if (editTier) {
        await api.b2b.updatePriceTier?.(editTier.id, payload);
        success('Price tier updated');
      } else {
        await api.b2b.createPriceTier(payload);
        success('Price tier created');
      }
      setShowModal(false);
      setEditTier(null);
      setForm({ name: '', discount_percent: '', description: '' });
      setSkuOverrides([]);
      load();
    } catch {
      toastError('Could not save price tier');
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (tier: any) => {
    setEditTier(tier);
    setForm({
      name: tier.name || '',
      discount_percent: String(tier.discount_percent || ''),
      description: tier.description || '',
    });
    const overrides = Object.entries(tier.pricing || {}).map(([sku, paise]) => ({
      sku,
      price_paise: String(Number(paise) / 100),
    }));
    setSkuOverrides(overrides.length > 0 ? overrides : []);
    setShowModal(true);
  };

  const addOverride = () => setSkuOverrides(prev => [...prev, { sku: '', price_paise: '' }]);
  const removeOverride = (i: number) => setSkuOverrides(prev => prev.filter((_, idx) => idx !== i));
  const updateOverride = (i: number, field: 'sku' | 'price_paise', val: string) =>
    setSkuOverrides(prev => prev.map((o, idx) => idx === i ? { ...o, [field]: val } : o));

  const filteredTiers = tiers.filter(t =>
    !searchQ || t.name?.toLowerCase().includes(searchQ.toLowerCase())
  );

  return (
    <>
      {/* Header Row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ position: 'relative', width: '260px' }}>
          <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Search tiers..." style={{ ...inp, paddingLeft: '30px' }} />
        </div>
        <button onClick={() => { setEditTier(null); setForm({ name: '', discount_percent: '', description: '' }); setSkuOverrides([]); setShowModal(true); }} style={btnPrimary}>
          <Plus size={14} /> Create Tier
        </button>
      </div>

      {/* Tiers Table */}
      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>{['Tier Name', 'Description', 'Discount %', 'Applied to Accounts', 'SKU Overrides', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={6} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>}
            {!loading && filteredTiers.length === 0 && (
              <tr><td colSpan={6} style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
                No price tiers yet. Create tiers to apply custom pricing to B2B accounts.
              </td></tr>
            )}
            {!loading && filteredTiers.map(tier => {
              const accountCount = getAccountsForTier(tier.id);
              const overrideCount = Object.keys(tier.pricing || {}).length;
              return (
                <tr key={tier.id}>
                  <td style={{ ...td, fontWeight: 700 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '11px', padding: '3px 8px', background: 'rgba(200,64,10,0.1)', color: 'var(--purple)', borderRadius: '20px', fontWeight: 600 }}>
                        {tier.name}
                      </span>
                    </div>
                  </td>
                  <td style={{ ...td, color: 'var(--text-secondary)', fontSize: '12px' }}>{tier.description || '—'}</td>
                  <td style={{ ...td, fontWeight: 700, color: 'var(--green)' }}>
                    {tier.discount_percent > 0 ? `-${tier.discount_percent}%` : '—'}
                  </td>
                  <td style={td}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Users size={14} color="var(--text-muted)" />
                      <span style={{ fontWeight: 600 }}>{accountCount}</span>
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>account{accountCount !== 1 ? 's' : ''}</span>
                    </div>
                  </td>
                  <td style={td}>
                    {overrideCount > 0
                      ? <span style={{ fontSize: '11px', padding: '2px 7px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)', borderRadius: '20px', fontWeight: 600 }}>{overrideCount} SKUs</span>
                      : <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>None</span>}
                  </td>
                  <td style={td}>
                    <button onClick={() => openEdit(tier)} style={btnSecondary}>Edit</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Tier Modal */}
      {showModal && (
        <Modal title={editTier ? `Edit Tier — ${editTier.name}` : 'Create Price Tier'} onClose={() => setShowModal(false)} wide>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Tier Name *</label>
                <input type="text" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} style={inp} placeholder="e.g. VIP, Enterprise, Wholesale" />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Global Discount %</label>
                <input type="number" min="0" max="100" value={form.discount_percent} onChange={e => setForm(f => ({ ...f, discount_percent: e.target.value }))} style={inp} placeholder="10" />
              </div>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Description</label>
              <input type="text" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} style={inp} placeholder="Describe this tier..." />
            </div>

            {/* Per-SKU Override Pricing Table */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600 }}>Per-SKU Override Pricing</label>
                  <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>Set exact prices for specific SKUs (overrides global discount)</p>
                </div>
                <button onClick={addOverride} style={{ padding: '4px 10px', background: 'var(--cream2)', border: '1px solid var(--card-border)', borderRadius: '6px', fontSize: '11px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Plus size={11} /> Add SKU
                </button>
              </div>

              {skuOverrides.length === 0 && (
                <div style={{ padding: '16px', background: 'var(--cream2)', borderRadius: '8px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                  No SKU overrides. The global discount % will apply to all products.
                </div>
              )}

              {skuOverrides.length > 0 && (
                <div style={{ border: '1px solid var(--card-border)', borderRadius: '8px', overflow: 'hidden' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: 'var(--cream2)' }}>
                        <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: 'var(--text-muted)', fontSize: '10px', textTransform: 'uppercase' }}>SKU</th>
                        <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: 'var(--text-muted)', fontSize: '10px', textTransform: 'uppercase' }}>B2B Price (₹)</th>
                        <th style={{ padding: '8px 12px', width: '40px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {skuOverrides.map((o, i) => (
                        <tr key={i} style={{ borderTop: '1px solid rgba(0,0,0,0.04)' }}>
                          <td style={{ padding: '8px 12px' }}>
                            <input type="text" placeholder="SKU-001" value={o.sku} onChange={e => updateOverride(i, 'sku', e.target.value)} style={{ ...inp, padding: '6px 8px' }} />
                          </td>
                          <td style={{ padding: '8px 12px' }}>
                            <input type="number" placeholder="Price in ₹" value={o.price_paise} onChange={e => updateOverride(i, 'price_paise', e.target.value)} style={{ ...inp, padding: '6px 8px' }} />
                          </td>
                          <td style={{ padding: '8px 12px' }}>
                            <button onClick={() => removeOverride(i)} style={{ padding: '4px 7px', background: 'none', border: '1px solid var(--cream3)', borderRadius: '6px', cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <button onClick={handleSave} disabled={saving || !form.name}
              style={{ ...btnPrimary, justifyContent: 'center', opacity: !form.name ? 0.5 : 1 }}>
              {saving ? 'Saving...' : editTier ? 'Update Tier' : 'Create Tier'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════════════════════
export default function B2B() {
  const [activeTab, setActiveTab] = useState<B2BTab>('accounts');

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', gap: '4px', background: 'var(--card-bg)', borderRadius: '10px', padding: '4px', width: 'fit-content', boxShadow: 'var(--shadow)' }}>
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{
            display: 'flex', alignItems: 'center', gap: '6px',
            padding: '10px 18px', borderRadius: '8px', border: 'none', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
            background: activeTab === tab.id ? 'var(--purple)' : 'transparent',
            color: activeTab === tab.id ? '#fff' : 'var(--text-secondary)',
          }}>
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>
      {activeTab === 'accounts'    && <AccountsTab />}
      {activeTab === 'quotes'      && <QuotesTab />}
      {activeTab === 'approvals'   && <ApprovalsTab />}
      {activeTab === 'invoices'    && <InvoicesTab />}
      {activeTab === 'price_tiers' && <PriceTiersTab />}
    </div>
  );
}
