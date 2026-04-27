import { useState, useEffect, useCallback } from 'react';
import { Loader2, Plus, Search, FileText, ArrowLeft, Send, RefreshCw, CheckCircle, XCircle, Calendar, IndianRupee, Package, Eye, Edit2, Copy, Trash2 } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

type QuoteStatus = 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'CONVERTED' | 'EXPIRED';
type LineItem = { id?: string; sku: string; product_name: string; quantity: string; unit_price: string; catalog_price?: number };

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

// ─── Color Configs ─────────────────────────────────────────────────────────────
const quoteStatusColors: Record<QuoteStatus, { bg: string; color: string }> = {
  DRAFT:    { bg: 'var(--cream2)', color: 'var(--text-muted)' },
  SENT:     { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
  ACCEPTED: { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' },
  REJECTED: { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' },
  CONVERTED:{ bg: 'rgba(200,64,10,0.1)', color: 'var(--purple)' },
  EXPIRED:  { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' },
};

// ─── Modal Component ───────────────────────────────────────────────────────────
function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: '24px', width: wide ? '800px' : '560px', maxWidth: '94vw', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>{title}</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)', lineHeight: 1 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ─── Status Badge Component ────────────────────────────────────────────────────
function StatusBadge({ status }: { status: string }) {
  const cfg = quoteStatusColors[status as QuoteStatus] || { bg: 'var(--cream2)', color: 'var(--text-muted)' };
  return (
    <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: cfg.bg, color: cfg.color, whiteSpace: 'nowrap' }}>
      {status}
    </span>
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

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN B2B QUOTES PAGE
// ═══════════════════════════════════════════════════════════════════════════════
export default function B2BQuotes() {
  const [quotes, setQuotes] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  
  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedQuote, setSelectedQuote] = useState<any | null>(null);
  
  // Form state
  const [form, setForm] = useState({ 
    account_id: '', 
    valid_days: '30', 
    notes: '',
  });
  const [lineItems, setLineItems] = useState<LineItem[]>([{ sku: '', product_name: '', quantity: '', unit_price: '' }]);
  const [saving, setSaving] = useState(false);

  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.b2b.getQuotes({ page_size: 100 })
      .then(d => setQuotes((d as any).results || []))
      .catch((e) => console.warn('b2b quotes load failed:', e))
      .finally(() => setLoading(false));
  }, [toastError]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    api.b2b.getAccounts({ page_size: 100 }).then(d => setAccounts((d as any).results || [])).catch(() => {});
    api.products.list({ page_size: 100 }).then((d: any) => setProducts(d.results || [])).catch(() => {});
  }, []);

  const filteredQuotes = quotes.filter(q => {
    const matchesSearch = !search || 
      q.quote_number?.toLowerCase().includes(search.toLowerCase()) ||
      q.account_name?.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || q.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const quoteTotal = lineItems.reduce((s, l) => s + (Number(l.quantity || 0) * Number(l.unit_price || 0)), 0);

  const addLine = () => setLineItems(prev => [...prev, { sku: '', product_name: '', quantity: '', unit_price: '' }]);
  const removeLine = (i: number) => setLineItems(prev => prev.filter((_, idx) => idx !== i));
  const updateLine = (i: number, field: keyof LineItem, val: string) =>
    setLineItems(prev => prev.map((l, idx) => idx === i ? { ...l, [field]: val } : l));

  const handleSave = async () => {
    if (!form.account_id || lineItems.length === 0) return;
    setSaving(true);
    try {
      await api.b2b.createQuote?.({
        account_id: form.account_id,
        valid_days: Number(form.valid_days),
        notes: form.notes,
        line_items: lineItems.filter(l => l.sku && l.quantity).map(l => ({
          sku: l.sku,
          product_name: l.product_name,
          quantity: Number(l.quantity),
          unit_price_paise: Number(l.unit_price) * 100,
        })),
      });
      success('Quote created successfully');
      setShowCreateModal(false);
      resetForm();
      load();
    } catch {
      toastError('Could not create quote');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async () => {
    if (!selectedQuote || !form.account_id) return;
    setSaving(true);
    try {
      await api.b2b.updateQuote?.(selectedQuote.id, {
        valid_days: Number(form.valid_days),
        notes: form.notes,
        line_items: lineItems.filter(l => l.sku && l.quantity).map(l => ({
          sku: l.sku,
          product_name: l.product_name,
          quantity: Number(l.quantity),
          unit_price_paise: Number(l.unit_price) * 100,
        })),
      });
      success('Quote updated');
      setShowEditModal(false);
      resetForm();
      load();
    } catch {
      toastError('Could not update quote');
    } finally {
      setSaving(false);
    }
  };

  const handleSend = async (id: string) => {
    try { 
      await api.b2b.sendQuote(id); 
      success('Quote sent to buyer'); 
      load(); 
    } catch { 
      toastError('Could not send quote'); 
    }
  };

  const handleConvert = async (id: string) => {
    if (!confirm('Convert this quote to an order? This action cannot be undone.')) return;
    try { 
      await api.b2b.convertToOrder(id); 
      success('Order created from quote'); 
      load(); 
    } catch { 
      toastError('Conversion failed'); 
    }
  };

  const handleDuplicate = async (quote: any) => {
    setForm({
      account_id: quote.account_id || '',
      valid_days: String(quote.valid_days || 30),
      notes: quote.notes || '',
    });
    setLineItems((quote.line_items || []).map((item: any) => ({
      sku: item.sku || '',
      product_name: item.product_name || '',
      quantity: String(item.quantity || ''),
      unit_price: String((item.unit_price_paise || item.unit_price || 0) / 100),
    })));
    setShowCreateModal(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this quote?')) return;
    try {
      await api.b2b.deleteQuote?.(id);
      success('Quote deleted');
      load();
    } catch {
      toastError('Could not delete quote');
    }
  };

  const resetForm = () => {
    setForm({ account_id: '', valid_days: '30', notes: '' });
    setLineItems([{ sku: '', product_name: '', quantity: '', unit_price: '' }]);
  };

  const openEditModal = (quote: any) => {
    if (quote.status !== 'DRAFT') {
      toastError('Only draft quotes can be edited');
      return;
    }
    setSelectedQuote(quote);
    setForm({
      account_id: quote.account_id || '',
      valid_days: String(quote.valid_days || 30),
      notes: quote.notes || '',
    });
    setLineItems((quote.line_items || []).map((item: any) => ({
      sku: item.sku || '',
      product_name: item.product_name || '',
      quantity: String(item.quantity || ''),
      unit_price: String((item.unit_price_paise || item.unit_price || 0) / 100),
    })));
    setShowEditModal(true);
  };

  const openDetailModal = (quote: any) => {
    setSelectedQuote(quote);
    setShowDetailModal(true);
  };

  // Check approval requirements
  const getApprovalInfo = (quote: any) => {
    const account = accounts.find(a => a.id === quote.account_id);
    if (!account) return { needs: false, tier: null as string | null };
    const total = quote.total_paise || quote.total_amount || 0;
    const tier2Threshold = account.tier_2_threshold_paise || account.tier_2_threshold || Infinity;
    if (total > tier2Threshold) return { needs: true, tier: 'TIER_2' };
    const autoApprove = account.auto_approve_limit_paise || account.auto_approve_limit || 0;
    if (total > autoApprove) return { needs: true, tier: 'TIER_1' };
    return { needs: false, tier: null };
  };

  // KPI calculations
  const draftCount = quotes.filter(q => q.status === 'DRAFT').length;
  const sentCount = quotes.filter(q => q.status === 'SENT').length;
  const acceptedCount = quotes.filter(q => q.status === 'ACCEPTED').length;
  const convertedCount = quotes.filter(q => q.status === 'CONVERTED').length;
  const totalValue = quotes.reduce((a, q) => a + (q.total_paise || q.total_amount || 0), 0);

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <button onClick={() => window.history.back()} style={{ ...btnSecondary, padding: '8px' }}>
          <ArrowLeft size={18} />
        </button>
        <h1 style={{ fontSize: '20px', fontWeight: 700, margin: 0 }}>B2B Quotes</h1>
      </div>

      {/* KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '14px' }}>
        <KPICard label="Total Quotes" value={quotes.length} color="var(--blue)" icon={<FileText size={16} />} />
        <KPICard label="Draft" value={draftCount} color="var(--text-muted)" />
        <KPICard label="Sent" value={sentCount} color="var(--blue)" />
        <KPICard label="Accepted" value={acceptedCount} color="var(--green)" />
        <KPICard label="Converted" value={convertedCount} color="var(--purple)" />
      </div>

      {/* Total Value Card */}
      <div style={{ ...cardStyle, padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Total Quote Value</div>
          <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--purple)' }}>{fmt(totalValue / 100)}</div>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <div style={{ textAlign: 'center', padding: '8px 16px', background: 'var(--cream2)', borderRadius: '8px' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Conversion Rate</div>
            <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--green)' }}>
              {quotes.length > 0 ? ((convertedCount / quotes.length) * 100).toFixed(1) : 0}%
            </div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <div style={{ position: 'relative', width: '280px' }}>
            <Search size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search quotes..."
              style={{ width: '100%', padding: '9px 12px 9px 34px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', background: 'var(--bg)', boxSizing: 'border-box' }}
            />
          </div>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', background: 'var(--bg)' }}>
            <option value="ALL">All Status</option>
            <option value="DRAFT">Draft</option>
            <option value="SENT">Sent</option>
            <option value="ACCEPTED">Accepted</option>
            <option value="REJECTED">Rejected</option>
            <option value="CONVERTED">Converted</option>
            <option value="EXPIRED">Expired</option>
          </select>
        </div>
        <button onClick={() => setShowCreateModal(true)} style={btnPrimary}>
          <Plus size={14} /> Create Quote
        </button>
      </div>

      {/* Quotes Table */}
      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {['Quote #', 'Buyer', 'Created', 'Expires', 'Total', 'Status', 'Approval', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={8} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>}
            {!loading && filteredQuotes.length === 0 && <tr><td colSpan={8} style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>No quotes found</td></tr>}
            {!loading && filteredQuotes.map(q => {
              const approvalInfo = getApprovalInfo(q);
              const isExpired = q.status === 'SENT' && q.expires_at && new Date(q.expires_at) < new Date();
              return (
                <tr key={q.id}>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--blue)' }}>{q.quote_number}</td>
                  <td style={td}>
                    <div style={{ fontWeight: 600 }}>{q.account_name || q.account?.company_name || '—'}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{q.account?.contact_email || ''}</div>
                  </td>
                  <td style={{ ...td, fontSize: '12px', color: 'var(--text-secondary)' }}>{fmtDate(q.created_at)}</td>
                  <td style={{ ...td, fontSize: '12px', color: isExpired ? 'var(--red)' : 'var(--text-secondary)' }}>
                    {isExpired ? 'Expired' : fmtDate(q.expires_at)}
                  </td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 600 }}>{fmt((q.total_paise || q.total_amount || 0) / 100)}</td>
                  <td style={td}><StatusBadge status={q.status} /></td>
                  <td style={td}>
                    {approvalInfo.needs && q.status === 'DRAFT' && (
                      <span style={{ fontSize: '10px', padding: '2px 6px', background: 'rgba(245,158,11,0.1)', color: 'var(--amber)', borderRadius: '4px' }}>
                        {approvalInfo.tier}
                      </span>
                    )}
                  </td>
                  <td style={td}>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <button onClick={() => openDetailModal(q)} style={{ padding: '6px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)', border: 'none', borderRadius: '6px', cursor: 'pointer' }}>
                        <Eye size={14} />
                      </button>
                      {q.status === 'DRAFT' && (
                        <>
                          <button onClick={() => handleSend(q.id)} style={{ padding: '6px', background: 'rgba(34,197,94,0.1)', color: 'var(--green)', border: 'none', borderRadius: '6px', cursor: 'pointer' }}>
                            <Send size={14} />
                          </button>
                          <button onClick={() => openEditModal(q)} style={{ padding: '6px', background: 'var(--cream2)', color: 'var(--text-secondary)', border: '1px solid var(--cream3)', borderRadius: '6px', cursor: 'pointer' }}>
                            <Edit2 size={14} />
                          </button>
                          <button onClick={() => handleDelete(q.id)} style={{ padding: '6px', background: 'rgba(239,68,68,0.1)', color: 'var(--red)', border: 'none', borderRadius: '6px', cursor: 'pointer' }}>
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                      {q.status === 'ACCEPTED' && (
                        <button onClick={() => handleConvert(q.id)} style={{ padding: '6px 10px', background: 'rgba(200,64,10,0.1)', color: 'var(--purple)', border: '1px solid rgba(200,64,10,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>
                          Convert
                        </button>
                      )}
                      <button onClick={() => handleDuplicate(q)} style={{ padding: '6px', background: 'var(--cream2)', color: 'var(--text-secondary)', border: '1px solid var(--cream3)', borderRadius: '6px', cursor: 'pointer' }}>
                        <Copy size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Create Quote Modal */}
      {showCreateModal && (
        <Modal title="Create B2B Quote" onClose={() => setShowCreateModal(false)} wide>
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

            {/* Line Items */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <label style={{ fontSize: '12px', fontWeight: 600 }}>Line Items</label>
                <button onClick={addLine} style={{ padding: '4px 10px', background: 'var(--cream2)', border: '1px solid var(--card-border)', borderRadius: '6px', fontSize: '11px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Plus size={11} /> Add Item
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {lineItems.map((l, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 120px 80px 100px auto', gap: '8px', alignItems: 'center' }}>
                    <input type="text" placeholder="Product name" value={l.product_name} onChange={e => updateLine(i, 'product_name', e.target.value)} style={{ ...inp }} />
                    <input type="text" placeholder="SKU" value={l.sku} onChange={e => updateLine(i, 'sku', e.target.value)} style={{ ...inp }} />
                    <input type="number" placeholder="Qty" value={l.quantity} onChange={e => updateLine(i, 'quantity', e.target.value)} style={{ ...inp }} />
                    <input type="number" placeholder="Unit ₹" value={l.unit_price} onChange={e => updateLine(i, 'unit_price', e.target.value)} style={{ ...inp }} />
                    {lineItems.length > 1 ? (
                      <button onClick={() => removeLine(i)} style={{ padding: '6px 8px', background: 'none', border: '1px solid var(--cream3)', borderRadius: '6px', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '14px' }}>×</button>
                    ) : <div />}
                  </div>
                ))}
              </div>
              <div style={{ textAlign: 'right', fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '12px', padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                Quote Total: <span style={{ fontFamily: 'var(--mono)', color: 'var(--purple)', fontSize: '18px' }}>{fmt(quoteTotal)}</span>
              </div>
            </div>

            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Notes</label>
              <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} style={{ ...inp, resize: 'none' }} placeholder="Terms, delivery instructions, special conditions..." />
            </div>

            <button onClick={handleSave} disabled={saving || !form.account_id}
              style={{ ...btnPrimary, justifyContent: 'center', opacity: !form.account_id ? 0.5 : 1 }}>
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Create Quote
            </button>
          </div>
        </Modal>
      )}

      {/* Edit Quote Modal */}
      {showEditModal && selectedQuote && (
        <Modal title={`Edit Quote ${selectedQuote.quote_number}`} onClose={() => setShowEditModal(false)} wide>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Valid for (days)</label>
                <input type="number" value={form.valid_days} onChange={e => setForm(f => ({ ...f, valid_days: e.target.value }))} style={inp} />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Buyer</label>
                <input type="text" value={accounts.find(a => a.id === form.account_id)?.company_name || ''} disabled style={{ ...inp, background: 'var(--cream2)' }} />
              </div>
            </div>

            {/* Line Items */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <label style={{ fontSize: '12px', fontWeight: 600 }}>Line Items</label>
                <button onClick={addLine} style={{ padding: '4px 10px', background: 'var(--cream2)', border: '1px solid var(--card-border)', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>
                  <Plus size={11} /> Add
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {lineItems.map((l, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 120px 80px 100px auto', gap: '8px', alignItems: 'center' }}>
                    <input type="text" placeholder="Product name" value={l.product_name} onChange={e => updateLine(i, 'product_name', e.target.value)} style={{ ...inp }} />
                    <input type="text" placeholder="SKU" value={l.sku} onChange={e => updateLine(i, 'sku', e.target.value)} style={{ ...inp }} />
                    <input type="number" placeholder="Qty" value={l.quantity} onChange={e => updateLine(i, 'quantity', e.target.value)} style={{ ...inp }} />
                    <input type="number" placeholder="Unit ₹" value={l.unit_price} onChange={e => updateLine(i, 'unit_price', e.target.value)} style={{ ...inp }} />
                    {lineItems.length > 1 && (
                      <button onClick={() => removeLine(i)} style={{ padding: '6px 8px', background: 'none', border: '1px solid var(--cream3)', borderRadius: '6px', cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
                    )}
                  </div>
                ))}
              </div>
              <div style={{ textAlign: 'right', fontSize: '14px', fontWeight: 700, marginTop: '12px' }}>
                Total: <span style={{ fontFamily: 'var(--mono)', color: 'var(--purple)' }}>{fmt(quoteTotal)}</span>
              </div>
            </div>

            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Notes</label>
              <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} style={{ ...inp, resize: 'none' }} />
            </div>

            <button onClick={handleUpdate} disabled={saving}
              style={{ ...btnPrimary, justifyContent: 'center', opacity: saving ? 0.5 : 1 }}>
              {saving ? 'Saving...' : 'Update Quote'}
            </button>
          </div>
        </Modal>
      )}

      {/* Quote Detail Modal */}
      {showDetailModal && selectedQuote && (
        <Modal title={`Quote ${selectedQuote.quote_number}`} onClose={() => setShowDetailModal(false)} wide>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Header Info */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px' }}>
              <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Buyer</div>
                <div style={{ fontSize: '13px', fontWeight: 600 }}>{selectedQuote.account_name || selectedQuote.account?.company_name}</div>
              </div>
              <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Total Amount</div>
                <div style={{ fontSize: '16px', fontWeight: 700, fontFamily: 'var(--mono)', color: 'var(--purple)' }}>
                  {fmt((selectedQuote.total_paise || selectedQuote.total_amount || 0) / 100)}
                </div>
              </div>
              <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Status</div>
                <div><StatusBadge status={selectedQuote.status} /></div>
              </div>
              <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Valid Until</div>
                <div style={{ fontSize: '13px', fontWeight: 600 }}>{fmtDate(selectedQuote.expires_at)}</div>
              </div>
            </div>

            {/* Quote Items */}
            <div>
              <h4 style={{ fontSize: '12px', fontWeight: 700, marginBottom: '12px', textTransform: 'uppercase', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Package size={14} /> Quote Items
              </h4>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: 'var(--cream2)' }}>
                    {['SKU', 'Product', 'Qty', 'Unit Price', 'Total', 'Discount'].map(h => (
                      <th key={h} style={{ padding: '10px 8px', textAlign: 'left', fontWeight: 600, color: 'var(--text-muted)', fontSize: '10px', textTransform: 'uppercase' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(selectedQuote.line_items || []).map((item: any, idx: number) => {
                    const catalogPrice = item.catalog_price_paise || item.catalog_price || 0;
                    const unitPrice = item.unit_price_paise || item.unit_price || 0;
                    const discount = catalogPrice > 0 ? ((catalogPrice - unitPrice) / catalogPrice * 100) : 0;
                    return (
                      <tr key={idx} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                        <td style={{ padding: '10px 8px', fontFamily: 'var(--mono)', fontSize: '11px' }}>{item.sku}</td>
                        <td style={{ padding: '10px 8px' }}>{item.product_name}</td>
                        <td style={{ padding: '10px 8px' }}>{item.quantity}</td>
                        <td style={{ padding: '10px 8px', fontFamily: 'var(--mono)' }}>{fmt(unitPrice / 100)}</td>
                        <td style={{ padding: '10px 8px', fontFamily: 'var(--mono)', fontWeight: 600 }}>{fmt((item.total_paise || item.total || item.quantity * unitPrice) / 100)}</td>
                        <td style={{ padding: '10px 8px' }}>
                          {discount > 0 && (
                            <span style={{ fontSize: '11px', color: 'var(--green)', fontWeight: 600 }}>-{discount.toFixed(1)}%</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Quote Summary */}
            <div style={{ padding: '16px', background: 'rgba(59,130,246,0.05)', borderRadius: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span style={{ fontSize: '13px' }}>Subtotal:</span>
                <span style={{ fontFamily: 'var(--mono)' }}>{fmt((selectedQuote.subtotal_paise || selectedQuote.subtotal || selectedQuote.total_paise || selectedQuote.total_amount || 0) / 100)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span style={{ fontSize: '13px' }}>Tax:</span>
                <span style={{ fontFamily: 'var(--mono)' }}>{fmt((selectedQuote.tax_paise || selectedQuote.tax_total || 0) / 100)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '16px', fontWeight: 700, borderTop: '1px solid var(--cream3)', paddingTop: '8px' }}>
                <span>Total:</span>
                <span style={{ fontFamily: 'var(--mono)', color: 'var(--purple)' }}>{fmt((selectedQuote.total_paise || selectedQuote.total_amount || 0) / 100)}</span>
              </div>
            </div>

            {/* Notes */}
            {selectedQuote.notes && (
              <div>
                <h4 style={{ fontSize: '12px', fontWeight: 700, marginBottom: '8px', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Notes</h4>
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)', padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>{selectedQuote.notes}</p>
              </div>
            )}

            {/* Actions */}
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              {selectedQuote.status === 'DRAFT' && (
                <button onClick={() => { handleSend(selectedQuote.id); setShowDetailModal(false); }} style={btnPrimary}>
                  <Send size={14} /> Send to Buyer
                </button>
              )}
              {selectedQuote.status === 'ACCEPTED' && (
                <button onClick={() => { handleConvert(selectedQuote.id); setShowDetailModal(false); }} style={{ ...btnPrimary, background: 'var(--grad-sun-veggie)', color: '#fff' }}>
                  <RefreshCw size={14} /> Convert to Order
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
