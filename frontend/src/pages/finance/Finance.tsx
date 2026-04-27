import React, { useState, useEffect, useCallback } from 'react';
import { IndianRupee, Landmark, FileText, CreditCard, BarChart2, Download, CheckCircle, AlertTriangle, RefreshCw, Loader2, TrendingUp, Receipt, ChevronDown, ChevronUp, Upload, Percent, Truck, FileSpreadsheet, Wallet, ScrollText, FileCheck, Eye, EyeOff, Settings, Clock, Users } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import { formatCurrency } from '../../utils/formatters';

type FinanceTab =
  | 'invoices'
  | 'payments'
  | 'reconciliation'
  | 'tax'
  | 'settlements'
  | 'cod'
  | 'settlement_files'
  | 'gst_returns'
  | 'einvoice_queue'
  | 'ar_aging'
  | 'gst_settings'
  | 'tds';

const fmt = (n: any) => formatCurrency(Number(n || 0));
const fmtDate = (d: any) => d ? new Date(d).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—';

const cardStyle = { background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)' };
const btnPrimary = { padding: '8px 14px', background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' };
const btnSecondary = { padding: '8px 14px', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' };

// Helper for direct API calls
const post = (url: string, data?: any) => api.post(url, data);
const patch = (url: string, data?: any) => api.patch(url, data);
const del = (url: string) => api.del(url);

const StatusBadge = ({ status }: { status: string }) => {
  const map: Record<string, { bg: string; color: string }> = {
    ISSUED: { bg: 'var(--blue)', color: '#fff' },
    PAID: { bg: 'var(--green)', color: '#fff' },
    OVERDUE: { bg: 'var(--red)', color: '#fff' },
    CANCELLED: { bg: 'var(--text-muted)', color: '#fff' },
    MATCHED: { bg: 'var(--green)', color: '#fff' },
    DISCREPANCY: { bg: 'var(--red)', color: '#fff' },
    RESOLVED: { bg: 'var(--text-secondary)', color: '#fff' },
    PENDING: { bg: 'var(--amber)', color: '#fff' },
    COLLECTED: { bg: 'var(--green)', color: '#fff' },
    REMITTED: { bg: 'var(--blue)', color: '#fff' },
    NOT_COLLECTED: { bg: 'var(--red)', color: '#fff' },
  };
  const style = map[status] || { bg: 'var(--text-muted)', color: '#fff' };
  return <span style={{ fontSize: '11px', fontWeight: 600, padding: '3px 10px', borderRadius: '20px', background: style.bg, color: style.color }}>{status}</span>;
};

// ─── Tax Rule Modal ───────────────────────────────────────────────────────────
function TaxRuleModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ 
    name: '', 
    hsn_code: '', 
    rate: '', 
    tax_type: 'GST',
    cgst_rate: '',
    sgst_rate: '',
    igst_rate: '',
    is_active: true 
  });
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  const setF = (k: string, v: any) => setForm(f => ({ ...f, [k]: v }));
  
  const handleSubmit = async () => {
    if (!form.name.trim() || !form.hsn_code.trim() || !form.rate) { 
      toastError('Name, HSN code and tax rate are required'); 
      return; 
    }
    setSaving(true);
    try {
      await post('/finance/tax-rules/', { 
        name: form.name,
        hsn_code: form.hsn_code,
        rate: Number(form.rate),
        tax_type: form.tax_type,
        cgst_rate: form.cgst_rate ? Number(form.cgst_rate) : null,
        sgst_rate: form.sgst_rate ? Number(form.sgst_rate) : null,
        igst_rate: form.igst_rate ? Number(form.igst_rate) : null,
        is_active: form.is_active,
      });
      success('Tax rule created');
      onDone();
      onClose();
    } catch { toastError('Failed to create tax rule'); }
    finally { setSaving(false); }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: '24px', width: '440px', maxWidth: '95vw', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Add Tax Rule</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Rule Name *</label>
            <input value={form.name} onChange={e => setF('name', e.target.value)} style={{ width: '100%', padding: '9px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', fontSize: '13px' }} placeholder="GST 18%" />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>HSN Code *</label>
              <input value={form.hsn_code} onChange={e => setF('hsn_code', e.target.value)} style={{ width: '100%', padding: '9px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', fontSize: '13px', fontFamily: 'var(--mono)' }} placeholder="61099090" />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Tax Rate % *</label>
              <input type="number" min="0" max="100" step="0.01" value={form.rate} onChange={e => setF('rate', e.target.value)} style={{ width: '100%', padding: '9px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', fontSize: '13px' }} placeholder="18" />
            </div>
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Tax Type</label>
            <select value={form.tax_type} onChange={e => setF('tax_type', e.target.value)} style={{ width: '100%', padding: '9px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', fontSize: '13px', background: 'var(--bg)' }}>
              <option value="GST">GST</option>
              <option value="IGST">IGST</option>
              <option value="VAT">VAT</option>
              <option value="SALES_TAX">Sales Tax</option>
              <option value="SERVICE_TAX">Service Tax</option>
            </select>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
            <div>
              <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>CGST %</label>
              <input type="number" min="0" value={form.cgst_rate} onChange={e => setF('cgst_rate', e.target.value)} style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid var(--card-border)', fontSize: '12px' }} placeholder="9" />
            </div>
            <div>
              <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>SGST %</label>
              <input type="number" min="0" value={form.sgst_rate} onChange={e => setF('sgst_rate', e.target.value)} style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid var(--card-border)', fontSize: '12px' }} placeholder="9" />
            </div>
            <div>
              <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>IGST %</label>
              <input type="number" min="0" value={form.igst_rate} onChange={e => setF('igst_rate', e.target.value)} style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid var(--card-border)', fontSize: '12px' }} placeholder="18" />
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 0' }}>
            <input type="checkbox" checked={form.is_active} onChange={e => setF('is_active', e.target.checked)} id="tax_active" />
            <label htmlFor="tax_active" style={{ fontSize: '13px', cursor: 'pointer' }}>Active</label>
          </div>
          <button onClick={handleSubmit} disabled={saving} style={{ padding: '10px', background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}>
            {saving ? 'Saving…' : 'Create Rule'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Invoices Tab ─────────────────────────────────────────────────────────────
const InvoicesTab = () => {
  const { success, error: toastError } = useToast();
  const [invoices, setInvoices] = useState<any[]>([]);
  const [stats, setStats] = useState<any>({});
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<string | null>(null);
  const [expandedData, setExpandedData] = useState<any>(null);
  const [expandLoading, setExpandLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [inv, s] = await Promise.all([
        api.finance.getInvoices().catch(() => ({ results: [] })),
        api.finance.getDashboardStats().catch(() => ({})),
      ]);
      setInvoices(Array.isArray(inv.results) ? inv.results : Array.isArray(inv) ? inv : []);
      setStats(s || {});
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleSelect = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selected.size === filteredInvoices.length) setSelected(new Set());
    else setSelected(new Set(filteredInvoices.map((i: any) => i.id)));
  };

  const handleExpand = async (id: string) => {
    if (expanded === id) { setExpanded(null); return; }
    setExpanded(id);
    setExpandLoading(true);
    try {
      const data = await api.finance.getInvoice(id);
      setExpandedData(data);
    } catch { setExpandedData(null); }
    finally { setExpandLoading(false); }
  };

  const handleDownloadPdf = (id: string) => {
    const url = api.finance.downloadInvoicePdf(id);
    window.open(url, '_blank');
  };

  const handleMarkPaid = async (id: string) => {
    try {
      await api.finance.markInvoicePaid(id);
      success('Invoice marked as paid');
      load();
    } catch (e: any) {
      toastError(e.message || 'Failed to mark paid');
    }
  };

  const filteredInvoices = statusFilter === 'ALL' ? invoices : invoices.filter((i: any) => i.status === statusFilter);
  const taxBreak = (expandedData?.taxBreakdown || {}) as any;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px' }}>
        {[
          { label: 'Total Invoiced', value: fmt(stats.totalInvoiced || 0), icon: FileCheck, color: 'var(--blue)' },
          { label: 'GST Collected', value: fmt(stats.totalGst || 0), icon: IndianRupee, color: 'var(--green)' },
          { label: 'Issued', value: stats.issued ?? 0, icon: FileText, color: 'var(--blue)' },
          { label: 'Paid', value: stats.paid ?? 0, icon: CheckCircle, color: 'var(--green)' },
        ].map((s, i) => (
          <div key={i} style={{ ...cardStyle, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: `${s.color}15`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <s.icon size={18} style={{ color: s.color }} />
            </div>
            <div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{s.label}</p>
              <p style={{ fontSize: '18px', fontWeight: 700 }}>{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
          {selected.size > 0 && (
            <button style={{ ...btnPrimary, background: 'var(--blue)' }} onClick={() => {
              success(`Bulk PDF download started for ${selected.size} invoice${selected.size > 1 ? 's' : ''}`);
              selected.forEach(id => {
                const url = api.finance.downloadInvoicePdf(id);
                window.open(url, '_blank');
              });
            }}>
              <Download size={13} /> Download ({selected.size})
            </button>
          )}
          <div style={{ width: '1px', height: '20px', background: 'var(--card-border)', margin: '0 4px' }} />
          {['ALL', 'ISSUED', 'PAID', 'OVERDUE'].map(s => (
            <button key={s} onClick={() => setStatusFilter(s)} style={{
              padding: '6px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 600,
              background: statusFilter === s ? 'var(--purple)' : 'var(--bg-secondary)',
              color: statusFilter === s ? '#fff' : 'var(--text-secondary)', border: 'none', cursor: 'pointer'
            }}>{s}</button>
          ))}
        </div>
        <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{filteredInvoices.length} invoices</span>
      </div>

      {/* Table */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}>
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
        </div>
      ) : (
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream2)' }}>
              <tr>
                <th style={{ padding: '12px 16px', width: '40px' }}><input type="checkbox" checked={selected.size === filteredInvoices.length && filteredInvoices.length > 0} onChange={toggleAll} /></th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Invoice #</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Order</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Customer</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Date</th>
                <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Amount</th>
                <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>GST</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Status</th>
                <th style={{ padding: '12px 16px', textAlign: 'center', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredInvoices.length === 0 && <tr><td colSpan={9} style={{ textAlign: 'center', padding: '48px 0', color: 'var(--text-muted)' }}>No invoices found</td></tr>}
              {filteredInvoices.map((inv: any) => (
                <React.Fragment key={inv.id}>
                  <tr style={{ borderBottom: '1px solid var(--cream2)' }}>
                    <td style={{ padding: '12px 16px' }} onClick={e => e.stopPropagation()}><input type="checkbox" checked={selected.has(inv.id)} onChange={() => toggleSelect(inv.id)} /></td>
                    <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px', fontWeight: 600, color: 'var(--blue)' }}>{inv.invoice_number || inv.id}</td>
                    <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>{inv.order_number || '—'}</td>
                    <td style={{ padding: '12px 16px', color: 'var(--text-primary)' }}>{inv.customer_name || '—'}</td>
                    <td style={{ padding: '12px 16px', color: 'var(--text-muted)', fontSize: '12px' }}>{fmtDate(inv.created_at)}</td>
                    <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 600 }}>{fmt(inv.amount)}</td>
                    <td style={{ padding: '12px 16px', textAlign: 'right', color: 'var(--text-muted)' }}>{fmt(inv.tax_amount)}</td>
                    <td style={{ padding: '12px 16px' }}><StatusBadge status={inv.status} /></td>
                    <td style={{ padding: '12px 16px', textAlign: 'center' }} onClick={e => e.stopPropagation()}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                        <button onClick={() => handleDownloadPdf(inv.id)} style={{ padding: '6px', borderRadius: '6px', border: 'none', background: 'transparent', cursor: 'pointer' }} title="Download PDF"><Download size={14} style={{ color: 'var(--text-muted)' }} /></button>
                        {inv.status === 'ISSUED' && <button onClick={() => handleMarkPaid(inv.id)} style={{ padding: '6px', borderRadius: '6px', border: 'none', background: 'transparent', cursor: 'pointer' }} title="Mark Paid"><CheckCircle size={14} style={{ color: 'var(--green)' }} /></button>}
                        <button onClick={() => handleExpand(inv.id)} style={{ padding: '6px', borderRadius: '6px', border: 'none', background: 'transparent', cursor: 'pointer' }}>{expanded === inv.id ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>
                      </div>
                    </td>
                  </tr>
                  {expanded === inv.id && (
                    <tr>
                      <td colSpan={9} style={{ background: 'var(--cream)', padding: '16px 24px' }}>
                        {expandLoading ? <Loader2 size={16} className="animate-spin" /> : expandedData ? (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', fontSize: '13px' }}>
                            <div>
                              <p style={{ fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '4px' }}>Tax Breakdown</p>
                              {taxBreak.cgst > 0 && <p style={{ fontSize: '12px' }}>CGST: {fmt(taxBreak.cgst)} · SGST: {fmt(taxBreak.sgst)}</p>}
                              {taxBreak.igst > 0 && <p style={{ fontSize: '12px' }}>IGST: {fmt(taxBreak.igst)}</p>}
                              <p style={{ fontSize: '12px', fontWeight: 600, marginTop: '4px' }}>Subtotal: {fmt(taxBreak.subtotal)}</p>
                            </div>
                            <div>
                              <p style={{ fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '4px' }}>Payment</p>
                              <p style={{ fontSize: '12px' }}>Method: {expandedData.payment_method || '—'}</p>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                              <button onClick={() => handleDownloadPdf(inv.id)} style={btnPrimary}><Download size={12} /> Download PDF</button>
                            </div>
                          </div>
                        ) : <p style={{ color: 'var(--text-muted)' }}>Failed to load details</p>}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ─── Payments Tab ─────────────────────────────────────────────────────────────
const PaymentsTab = () => {
  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [methodFilter, setMethodFilter] = useState<string>('ALL');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.payments.list().catch(() => ({ results: [] }));
      setPayments(Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filteredPayments = methodFilter === 'ALL' ? payments : payments.filter((p: any) => (p.method || '').toUpperCase() === methodFilter);
  const totalCollected = payments.filter(p => p.status === 'PAID').reduce((s: number, p: any) => s + Number(p.amount), 0);
  const codPending = payments.filter(p => p.method === 'COD' && p.status !== 'PAID').reduce((s: number, p: any) => s + Number(p.amount), 0);
  const refunds = payments.filter(p => p.status === 'REFUNDED').reduce((s: number, p: any) => s + Number(p.amount), 0);

  const methodColors: Record<string, string> = { RAZORPAY: 'var(--blue)', CASHFREE: 'var(--teal)', PHONEPE: 'var(--purple)', COD: 'var(--lemon)', UPI: 'var(--green)', CARD: 'var(--pink)' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>
        {[
          { label: 'Total Collected', value: fmt(totalCollected), color: 'var(--green)' },
          { label: 'COD Pending', value: fmt(codPending), color: 'var(--lemon-dark)' },
          { label: 'Refunds', value: fmt(refunds), color: 'var(--red)' },
        ].map((s, i) => (
          <div key={i} style={{ ...cardStyle, padding: '16px 20px' }}>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{s.label}</p>
            <p style={{ fontSize: '22px', fontWeight: 700, color: s.color, marginTop: '4px' }}>{s.value}</p>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '6px' }}>
          {['ALL', 'RAZORPAY', 'COD', 'UPI'].map(m => (
            <button key={m} onClick={() => setMethodFilter(m)} style={{
              padding: '6px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 600,
              background: methodFilter === m ? (methodColors[m] || 'var(--purple)') : 'var(--bg-secondary)',
              color: methodFilter === m ? '#fff' : 'var(--text-secondary)', border: 'none', cursor: 'pointer'
            }}>{m}</button>
          ))}
        </div>
        <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} /></div>
      ) : (
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream2)' }}>
              <tr>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Txn ID</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Order</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Gateway</th>
                <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Amount</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Status</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Date</th>
              </tr>
            </thead>
            <tbody>
              {filteredPayments.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', padding: '48px 0', color: 'var(--text-muted)' }}>No payment records</td></tr>}
              {filteredPayments.map((p: any) => (
                <tr key={p.id} style={{ borderBottom: '1px solid var(--cream2)' }}>
                  <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px' }}>{p.transaction_id || p.id}</td>
                  <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px', color: 'var(--blue)' }}>{p.order_number || '—'}</td>
                  <td style={{ padding: '12px 16px' }}><span style={{ fontSize: '11px', fontWeight: 600, padding: '3px 10px', borderRadius: '20px', background: `${methodColors[(p.method || '').toUpperCase()] || 'var(--text-muted)'}15`, color: methodColors[(p.method || '').toUpperCase()] || 'var(--text-muted)' }}>{p.method || '—'}</span></td>
                  <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 600 }}>{fmt(p.amount)}</td>
                  <td style={{ padding: '12px 16px' }}><StatusBadge status={p.status} /></td>
                  <td style={{ padding: '12px 16px', color: 'var(--text-muted)', fontSize: '12px' }}>{fmtDate(p.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ─── Reconciliation Tab ───────────────────────────────────────────────────────
const ReconciliationTab = () => {
  const { error: toastError } = useToast();
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.finance.getCarrierReconciliations().catch(() => ({ results: [] }));
      setRecords(Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const totalDiscrepancy = records.reduce((s: number, r: any) => s + Math.abs(Number(r.discrepancy_amount || 0)), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {totalDiscrepancy > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '10px', padding: '10px 16px' }}>
            <AlertTriangle size={15} style={{ color: 'var(--red)' }} />
            <span style={{ fontSize: '13px', color: 'var(--red)', fontWeight: 500 }}>Total discrepancy: {fmt(totalDiscrepancy)} · {records.filter((r: any) => r.status === 'DISCREPANCY' || r.status === 'PENDING').length} pending</span>
          </div>
        )}
        <button onClick={load} style={{ ...btnSecondary, marginLeft: 'auto' }}><RefreshCw size={13} /> Refresh</button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} /></div>
      ) : records.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: '64px 0' }}>
          <CheckCircle size={32} style={{ color: 'var(--green)', marginBottom: '12px' }} />
          <p style={{ fontWeight: 600 }}>All clear</p>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>No reconciliation records found.</p>
        </div>
      ) : (
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream2)' }}>
              <tr>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>AWB</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Carrier</th>
                <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Expected</th>
                <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Actual</th>
                <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Discrepancy</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {records.map((rec: any) => (
                <tr key={rec.id} style={{ borderBottom: '1px solid var(--cream2)', background: ['DISCREPANCY', 'PENDING'].includes(rec.status) ? 'rgba(239,68,68,0.03)' : undefined }}>
                  <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px' }}>{rec.awb || '—'}</td>
                  <td style={{ padding: '12px 16px', fontSize: '12px' }}>{rec.carrier_code || '—'}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'right' }}>{fmt(rec.expected_amount || 0)}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'right' }}>{fmt(rec.actual_amount || 0)}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 600, color: Number(rec.discrepancy_amount || 0) > 0 ? 'var(--red)' : 'var(--green)' }}>{Number(rec.discrepancy_amount || 0) > 0 ? fmt(rec.discrepancy_amount) : '✓'}</td>
                  <td style={{ padding: '12px 16px' }}><StatusBadge status={rec.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ─── Tax Rules Tab ────────────────────────────────────────────────────────────
const TaxTab = () => {
  const [rules, setRules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.finance.getTaxRules().then(d => setRules((d as any).results || [])).catch(() => {}).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleActive = async (id: number, current: boolean) => {
    try {
      await patch(`/finance/tax-rules/${id}/`, { is_active: !current });
      success(`Tax rule ${current ? 'deactivated' : 'activated'}`);
      load();
    } catch {
      toastError('Failed to update');
    }
  };

  const deleteRule = async (id: number) => {
    if (!confirm('Delete this tax rule?')) return;
    try {
      await del(`/finance/tax-rules/${id}/`);
      success('Tax rule deleted');
      load();
    } catch {
      toastError('Failed to delete');
    }
  };

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}>
      <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
    </div>
  );

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px' }}>
        <button onClick={() => setShowCreate(true)} style={btnPrimary}>
          <Percent size={14} /> Add Tax Rule
        </button>
      </div>
      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead style={{ background: 'var(--cream2)' }}>
            <tr>
              <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>HSN Code</th>
              <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Name</th>
              <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Rate %</th>
              <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Type</th>
              <th style={{ padding: '12px 16px', textAlign: 'center', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>CGST/SGST/IGST</th>
              <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Status</th>
              <th style={{ padding: '12px 16px', textAlign: 'center', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rules.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>No tax rules configured</td></tr>}
            {rules.map(r => (
              <tr key={r.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px' }}>{r.hsn_code || r.hsn || '—'}</td>
                <td style={{ padding: '12px 16px', fontWeight: 600 }}>{r.name}</td>
                <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 700, color: 'var(--purple)' }}>{r.rate}%</td>
                <td style={{ padding: '12px 16px' }}><span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: 'var(--cream2)', color: 'var(--text-secondary)' }}>{r.tax_type || r.type || 'GST'}</span></td>
                <td style={{ padding: '12px 16px', textAlign: 'center', fontSize: '11px' }}>
                  {r.cgst_rate ? `${r.cgst_rate}%` : '—'} / {r.sgst_rate ? `${r.sgst_rate}%` : '—'} / {r.igst_rate ? `${r.igst_rate}%` : '—'}
                </td>
                <td style={{ padding: '12px 16px' }}>
                  <button onClick={() => toggleActive(r.id, r.is_active)} style={{ fontSize: '11px', fontWeight: 700, color: r.is_active ? 'var(--green)' : 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}>
                    {r.is_active ? '● Active' : '○ Inactive'}
                  </button>
                </td>
                <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                  <button onClick={() => deleteRule(r.id)} style={{ padding: '4px 8px', borderRadius: '4px', border: '1px solid var(--red)', background: 'transparent', color: 'var(--red)', fontSize: '10px', cursor: 'pointer' }}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {showCreate && <TaxRuleModal onClose={() => setShowCreate(false)} onDone={load} />}
    </>
  );
};

// ─── Settlements Tab ──────────────────────────────────────────────────────────
const SettlementsTab = () => {
  const [settlements, setSettlements] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api.finance.getPlatformSettlements().then(d => setSettlements((d as any).results || [])).catch(() => {}).finally(() => setLoading(false));
  }, []);
  const fmtS = (n: number) => formatCurrency(n || 0);
  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}>
      <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
    </div>
  );
  return (
    <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', overflow: 'hidden' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead style={{ background: 'var(--cream2)' }}>
          <tr>
            <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Platform</th>
            <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Settlement ID</th>
            <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Amount</th>
            <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Orders</th>
            <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Settled On</th>
            <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Status</th>
          </tr>
        </thead>
        <tbody>
          {settlements.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>No settlements yet</td></tr>}
          {settlements.map(s => (
            <tr key={s.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
              <td style={{ padding: '12px 16px' }}><span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)' }}>{s.platform}</span></td>
              <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '11.5px' }}>{s.settlement_id}</td>
              <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 700 }}>{fmtS(s.amount)}</td>
              <td style={{ padding: '12px 16px' }}>{s.orders_count || '—'}</td>
              <td style={{ padding: '12px 16px', color: 'var(--text-muted)', fontSize: '12px' }}>{s.settled_at ? new Date(s.settled_at).toLocaleDateString('en-IN') : '—'}</td>
              <td style={{ padding: '12px 16px' }}><span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', background: 'rgba(34,197,94,0.1)', color: 'var(--green)' }}>{s.status || 'SETTLED'}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

// ─── COD Reconciliation Tab ───────────────────────────────────────────────────
const CodTab = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [shipments, setShipments] = useState<any[]>([]);
  const [shipmentsLoading, setShipmentsLoading] = useState(false);
  const { success, error: toastError } = useToast();

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const codData = await api.finance.getCodReconciliation();
      setData(codData);
      // Load COD shipments
      setShipmentsLoading(true);
      const shipmentsData = await api.payments.getCODRemittances({ page_size: 50, ordering: '-created_at' });
      setShipments((shipmentsData as any).results || []);
    } catch {}
    finally { 
      setLoading(false); 
      setShipmentsLoading(false);
    }
  };

  const updateRemittanceStatus = async (id: number, status: string) => {
    try {
      await patch(`/payments/cod-remittances/${id}/`, { status });
      success('Status updated');
      loadData();
    } catch {
      toastError('Failed to update');
    }
  };

  const fmtC = (n: number) => formatCurrency(n || 0);
  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}>
      <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
    </div>
  );
  
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Stats Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '12px' }}>
        {[
          { label: 'COD Pending', value: fmtC(data?.total_cod_pending || 0), color: 'var(--amber)', icon: Truck },
          { label: 'Matched', value: fmtC(data?.total_matched || 0), color: 'var(--green)', icon: CheckCircle },
          { label: 'Discrepancy', value: fmtC(data?.total_discrepancy || 0), color: 'var(--red)', icon: AlertTriangle },
          { label: 'Not Collected', value: fmtC(data?.total_not_collected || 0), color: 'var(--text-muted)', icon: FileText },
        ].map(s => (
          <div key={s.label} style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '10px', padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: `${s.color}15`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <s.icon size={18} style={{ color: s.color }} />
            </div>
            <div>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px' }}>{s.label}</p>
              <p style={{ fontSize: '20px', fontWeight: 800, color: s.color }}>{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Carrier Breakdown */}
      {data?.by_carrier && (
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', padding: '16px' }}>
          <h4 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '12px' }}>By Carrier</h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '12px' }}>
            {Object.entries(data.by_carrier).map(([carrier, info]: [string, any]) => (
              <div key={carrier} style={{ background: 'var(--cream)', borderRadius: '8px', padding: '12px' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>{carrier}</div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Pending: {fmtC(info.pending)}</div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Remitted: {fmtC(info.remitted)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* COD Shipments Table */}
      <div>
        <h4 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '12px' }}>COD Shipments</h4>
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream2)' }}>
              <tr>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>AWB</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Carrier</th>
                <th style={{ padding: '10px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Amount</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Status</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Collected</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {shipmentsLoading ? (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: '40px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>
              ) : shipments.length === 0 ? (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>No COD shipments found</td></tr>
              ) : (
                shipments.map(s => (
                  <tr key={s.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                    <td style={{ padding: '10px 16px', fontFamily: 'var(--mono)', fontSize: '12px' }}>{s.awb_number || s.awb || '—'}</td>
                    <td style={{ padding: '10px 16px', fontSize: '12px' }}>{s.carrier || '—'}</td>
                    <td style={{ padding: '10px 16px', textAlign: 'right', fontWeight: 600 }}>{fmtC(s.amount || s.cod_amount)}</td>
                    <td style={{ padding: '10px 16px' }}><StatusBadge status={s.status} /></td>
                    <td style={{ padding: '10px 16px', fontSize: '12px', color: 'var(--text-muted)' }}>
                      {s.collected_at ? new Date(s.collected_at).toLocaleDateString('en-IN') : '—'}
                    </td>
                    <td style={{ padding: '10px 16px' }}>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        {s.status === 'PENDING' && (
                          <button onClick={() => updateRemittanceStatus(s.id, 'COLLECTED')} style={{ padding: '4px 8px', borderRadius: '4px', border: 'none', background: 'var(--green)', color: '#fff', fontSize: '10px', cursor: 'pointer' }}>Mark Collected</button>
                        )}
                        {s.status === 'COLLECTED' && (
                          <button onClick={() => updateRemittanceStatus(s.id, 'REMITTED')} style={{ padding: '4px 8px', borderRadius: '4px', border: 'none', background: 'var(--blue)', color: '#fff', fontSize: '10px', cursor: 'pointer' }}>Mark Remitted</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ─── Settlement Files Tab ─────────────────────────────────────────────────────
const SettlementFilesTab = () => {
  const [files, setFiles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const { success, error: toastError } = useToast();

  const load = () => {
    setLoading(true);
    api.finance.getSettlementFiles().then(d => setFiles((d as any).results || [])).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const handleProcess = async (id: string) => {
    setProcessingId(id);
    try { 
      await api.finance.processSettlementFile(id); 
      success('File processed');
      load(); 
    } catch {
      toastError('Failed to process file');
    } finally { setProcessingId(null); }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      
      await fetch('/api/finance/settlement-files/', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${localStorage.getItem('nexus_access_token')}` },
        body: formData,
      });
      success('File uploaded');
      load();
    } catch {
      toastError('Failed to upload');
    } finally {
      setUploading(false);
    }
  };

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}>
      <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
    </div>
  );

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px' }}>
        <label style={{ ...btnPrimary, cursor: uploading ? 'not-allowed' : 'pointer', opacity: uploading ? 0.6 : 1 }}>
          {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
          {uploading ? 'Uploading…' : 'Upload Settlement File'}
          <input type="file" accept=".csv,.xlsx,.xls" onChange={handleUpload} style={{ display: 'none' }} disabled={uploading} />
        </label>
      </div>
      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead style={{ background: 'var(--cream2)' }}>
            <tr>
              <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Filename</th>
              <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Uploaded</th>
              <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Status</th>
              <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Rows</th>
              <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Matched</th>
              <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {files.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>No settlement files uploaded yet</td></tr>}
            {files.map(f => (
              <tr key={f.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '11.5px' }}>{f.filename || f.file_name}</td>
                <td style={{ padding: '12px 16px', fontSize: '12px', color: 'var(--text-muted)' }}>{f.created_at ? new Date(f.created_at).toLocaleDateString('en-IN') : '—'}</td>
                <td style={{ padding: '12px 16px' }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '5px', background: f.status === 'PROCESSED' ? 'rgba(34,197,94,0.1)' : 'rgba(245,158,11,0.1)', color: f.status === 'PROCESSED' ? 'var(--green)' : 'var(--amber)' }}>
                    {f.status}
                  </span>
                </td>
                <td style={{ padding: '12px 16px' }}>{f.row_count || '—'}</td>
                <td style={{ padding: '12px 16px' }}>{f.matched_count || '—'}</td>
                <td style={{ padding: '12px 16px' }}>
                  {f.status !== 'PROCESSED' && (
                    <button onClick={() => handleProcess(f.id)} disabled={processingId === f.id} style={{ padding: '5px 12px', borderRadius: '6px', border: 'none', background: 'var(--grad-sun-veggie)', color: '#fff', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}>
                      {processingId === f.id ? <Loader2 size={12} className="animate-spin" /> : '▶ Process'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ─── GST Returns Tab (Phase 2.5) ──────────────────────────────────────────────
const GSTReturnsTab = () => {
  const { success, error: toastError } = useToast();
  const now = new Date();
  const [year, setYear] = useState<number>(now.getFullYear());
  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const fyStart = month < 4 ? year - 1 : year;
  const [fy, setFy] = useState<string>(`${fyStart}-${String((fyStart + 1) % 100).padStart(2, '0')}`);
  const [preview, setPreview] = useState<any>(null);
  const [previewTitle, setPreviewTitle] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [validation, setValidation] = useState<string | null>(null);

  const runPreview = async (which: 'gstr1' | 'gstr3b' | 'gstr9') => {
    setLoading(true);
    setPreview(null);
    setValidation(null);
    try {
      let data: any;
      if (which === 'gstr1') {
        data = await api.finance.previewGSTR1(year, month);
        setPreviewTitle(`GSTR-1 · ${year}-${String(month).padStart(2, '0')}`);
      } else if (which === 'gstr3b') {
        data = await api.finance.previewGSTR3B(year, month);
        setPreviewTitle(`GSTR-3B · ${year}-${String(month).padStart(2, '0')}`);
      } else {
        data = await api.finance.previewGSTR9(fy);
        setPreviewTitle(`GSTR-9 · FY ${fy}`);
      }
      setPreview(data);
    } catch (e: any) {
      toastError(e?.message || 'Preview failed');
    } finally {
      setLoading(false);
    }
  };

  const runExport = async (which: 'gstr1' | 'gstr3b') => {
    setLoading(true);
    try {
      if (which === 'gstr1') await api.finance.exportGSTR1(year, month);
      else await api.finance.exportGSTR3B(year, month);
      success('Export downloaded');
    } catch (e: any) {
      toastError(e?.message || 'Export failed');
    } finally {
      setLoading(false);
    }
  };

  const runValidate = async () => {
    setLoading(true);
    setValidation(null);
    try {
      const data: any = await api.finance.validateGSTR1(year, month);
      const totals = data?.reconciliation?.totals || {};
      const msgs: string[] = [];
      if ((data?.reconciliation?.b2b_count ?? 0) === 0 && (data?.reconciliation?.b2cs_count ?? 0) === 0) {
        msgs.push('No B2B/B2CS rows for this period');
      }
      const tax = (totals.cgst_rupees || 0) + (totals.sgst_rupees || 0) + (totals.igst_rupees || 0);
      msgs.push(`Invoices: ${totals.invoice_count ?? 0}`);
      msgs.push(`Taxable value: Rs.${totals.taxable_value_rupees ?? 0}`);
      msgs.push(`Tax collected: Rs.${tax}`);
      setValidation(msgs.join(' · '));
    } catch (e: any) {
      toastError(e?.message || 'Validation failed');
    } finally {
      setLoading(false);
    }
  };

  const yearOpts = Array.from({ length: 6 }, (_, i) => now.getFullYear() - i);
  const monthOpts = Array.from({ length: 12 }, (_, i) => i + 1);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Controls */}
      <div style={{ ...cardStyle, padding: '16px', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600 }}>Year</label>
          <select value={year} onChange={e => setYear(Number(e.target.value))} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid var(--card-border)' }}>
            {yearOpts.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600 }}>Month</label>
          <select value={month} onChange={e => setMonth(Number(e.target.value))} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid var(--card-border)' }}>
            {monthOpts.map(m => <option key={m} value={m}>{String(m).padStart(2, '0')}</option>)}
          </select>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600 }}>FY (GSTR-9)</label>
          <input value={fy} onChange={e => setFy(e.target.value)} placeholder="2025-26" style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid var(--card-border)', width: '100px', fontFamily: 'var(--mono)' }} />
        </div>
        <div style={{ flex: 1 }} />
        <button disabled={loading} onClick={() => runPreview('gstr1')} style={btnSecondary}>Preview GSTR-1</button>
        <button disabled={loading} onClick={() => runPreview('gstr3b')} style={btnSecondary}>Preview GSTR-3B</button>
        <button disabled={loading} onClick={() => runPreview('gstr9')} style={btnSecondary}>Preview GSTR-9</button>
        <button disabled={loading} onClick={runValidate} style={btnSecondary}>Validate</button>
        <button disabled={loading} onClick={() => runExport('gstr1')} style={btnPrimary}><Download size={13} /> Export GSTR-1</button>
        <button disabled={loading} onClick={() => runExport('gstr3b')} style={{ ...btnPrimary, background: 'var(--blue)' }}><Download size={13} /> Export GSTR-3B PDF</button>
      </div>

      {validation && (
        <div style={{ ...cardStyle, padding: '12px 16px', fontSize: '12px', color: 'var(--text-secondary)' }}>
          <strong>Validation:</strong> {validation}
        </div>
      )}

      {loading && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '20px' }}>
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
        </div>
      )}

      {preview && (
        <div style={{ ...cardStyle, padding: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
            <h4 style={{ fontSize: '13px', fontWeight: 700 }}>{previewTitle}</h4>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>JSON preview (dry-run)</span>
          </div>
          <pre style={{
            fontSize: '11px', fontFamily: 'var(--mono)',
            background: 'var(--cream)', padding: '12px', borderRadius: '6px',
            maxHeight: '480px', overflow: 'auto', margin: 0,
          }}>{JSON.stringify(preview, null, 2)}</pre>
        </div>
      )}
    </div>
  );
};

// ─── E-Invoice Queue Tab (Phase 2.7) ──────────────────────────────────────────
const EInvoiceQueueTab = () => {
  const { success, error: toastError } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [workingId, setWorkingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data: any = await api.finance.listEInvoiceQueue({ page_size: 100 });
      const list = Array.isArray(data?.results) ? data.results : Array.isArray(data) ? data : [];
      setRows(list.filter((i: any) =>
        i.irn_status === 'PENDING_IRN' || i.irn_status === 'FAILED' || i.irn_status === 'GENERATED',
      ));
    } catch (e: any) {
      toastError(e?.message || 'Failed to load queue');
    } finally {
      setLoading(false);
    }
  }, [toastError]);

  useEffect(() => { load(); }, [load]);

  const handleRetry = async (id: string) => {
    setWorkingId(id);
    try {
      await api.finance.retryIRN(id);
      success('Retry enqueued');
      load();
    } catch (e: any) {
      toastError(e?.message || 'Retry failed');
    } finally {
      setWorkingId(null);
    }
  };

  const handleCancel = async (id: string) => {
    const reason = prompt('Cancel IRN — reason code (1=Duplicate, 2=Data entry, 3=Order cancellation, 4=Other):', '1') || '1';
    setWorkingId(id);
    try {
      await api.finance.cancelIRN(id, reason);
      success('IRN cancelled');
      load();
    } catch (e: any) {
      toastError(e?.message || 'Cancel failed');
    } finally {
      setWorkingId(null);
    }
  };

  const statusColor = (s: string) => {
    if (s === 'GENERATED') return 'var(--green)';
    if (s === 'PENDING_IRN') return 'var(--amber)';
    if (s === 'FAILED') return 'var(--red)';
    return 'var(--text-muted)';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
          {rows.length} invoice{rows.length === 1 ? '' : 's'} in queue
        </div>
        <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}>
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
        </div>
      ) : (
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream2)' }}>
              <tr>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Invoice #</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Order</th>
                <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Grand Total</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>IRN Status</th>
                <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Retries</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Last Attempt</th>
                <th style={{ padding: '12px 16px', textAlign: 'center', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px 0', color: 'var(--text-muted)' }}>Queue empty — all invoices have IRNs</td></tr>
              )}
              {rows.map((inv: any) => (
                <tr key={inv.id} style={{ borderBottom: '1px solid var(--cream2)' }}>
                  <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px', fontWeight: 600, color: 'var(--blue)' }}>{inv.number}</td>
                  <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>{inv.order_id ? String(inv.order_id).slice(0, 8) : '—'}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 600 }}>{formatCurrency(inv.grand_total_paise || 0)}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '20px', color: '#fff', background: statusColor(inv.irn_status) }}>
                      {inv.irn_status}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px', textAlign: 'right', color: 'var(--text-muted)' }}>{inv.retry_count ?? '—'}</td>
                  <td style={{ padding: '12px 16px', color: 'var(--text-muted)', fontSize: '12px' }}>{fmtDate(inv.updated_at || inv.last_attempted_at)}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                    <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }}>
                      {(inv.irn_status === 'PENDING_IRN' || inv.irn_status === 'FAILED') && (
                        <button
                          disabled={workingId === inv.id}
                          onClick={() => handleRetry(inv.id)}
                          style={{ padding: '5px 10px', borderRadius: '6px', border: 'none', background: 'var(--grad-sun-veggie)', color: '#fff', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
                        >
                          {workingId === inv.id ? <Loader2 size={12} className="animate-spin" /> : 'Retry'}
                        </button>
                      )}
                      {inv.irn_status === 'GENERATED' && (
                        <button
                          disabled={workingId === inv.id}
                          onClick={() => handleCancel(inv.id)}
                          style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid var(--red)', background: 'transparent', color: 'var(--red)', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
                        >
                          Cancel IRN
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ─── AR Aging Tab (Phase 12) ──────────────────────────────────────────────────
const ARAgingTab = () => {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const { error: toastError } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.finance.getInvoices({ status: 'UNPAID', ordering: 'invoice_date', page_size: 200 }).catch(() => ({ results: [] }));
      setInvoices(Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : []);
    } catch { toastError('Failed to load invoices'); }
    finally { setLoading(false); }
  }, [toastError]);

  useEffect(() => { load(); }, [load]);

  const today = new Date();
  const getDays = (inv: any) => {
    const d = inv.invoice_date || inv.created_at;
    if (!d) return 0;
    return Math.floor((today.getTime() - new Date(d).getTime()) / 86400000);
  };

  const buckets = [
    { key: '0-30',  label: '0–30 days',   filter: (n: number) => n >= 0 && n <= 30 },
    { key: '31-60', label: '31–60 days',  filter: (n: number) => n >= 31 && n <= 60 },
    { key: '61-90', label: '61–90 days',  filter: (n: number) => n >= 61 && n <= 90 },
    { key: '90+',   label: '90+ days',    filter: (n: number) => n > 90 },
  ];

  const bucketed = buckets.map(b => ({
    ...b,
    items: invoices.filter(inv => b.filter(getDays(inv))),
  }));

  const totalAR = invoices.reduce((s: number, inv: any) => s + Number(inv.amount || 0), 0);
  const bucketColors = ['var(--green)', 'var(--amber)', 'var(--orange, #f97316)', 'var(--red)'];

  const toggleBucket = (key: string) =>
    setCollapsed(prev => ({ ...prev, [key]: !prev[key] }));

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}>
      <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* KPI Summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '12px' }}>
        <div style={{ ...cardStyle, padding: '16px 18px' }}>
          <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Total AR</p>
          <p style={{ fontSize: '20px', fontWeight: 800, color: 'var(--blue)', marginTop: '4px' }}>{fmt(totalAR)}</p>
          <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>{invoices.length} invoices</p>
        </div>
        {bucketed.map((b, i) => {
          const total = b.items.reduce((s: number, inv: any) => s + Number(inv.amount || 0), 0);
          return (
            <div key={b.key} style={{ ...cardStyle, padding: '16px 18px' }}>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>{b.label}</p>
              <p style={{ fontSize: '20px', fontWeight: 800, color: bucketColors[i], marginTop: '4px' }}>{fmt(total)}</p>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>{b.items.length} invoices</p>
            </div>
          );
        })}
      </div>

      {/* Refresh */}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
      </div>

      {/* Buckets */}
      {bucketed.map((b, bi) => {
        const total = b.items.reduce((s: number, inv: any) => s + Number(inv.amount || 0), 0);
        const isOpen = !collapsed[b.key];
        return (
          <div key={b.key} style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
            {/* Bucket header */}
            <button
              onClick={() => toggleBucket(b.key)}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px', background: 'var(--cream2)', border: 'none', cursor: 'pointer', textAlign: 'left' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <Clock size={15} style={{ color: bucketColors[bi] }} />
                <span style={{ fontWeight: 700, fontSize: '14px' }}>{b.label}</span>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{b.items.length} invoice{b.items.length !== 1 ? 's' : ''}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <span style={{ fontWeight: 700, fontSize: '15px', color: bucketColors[bi] }}>{fmt(total)}</span>
                {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </div>
            </button>

            {isOpen && (
              <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--card-border)' }}>
                    <th style={{ padding: '10px 20px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Customer</th>
                    <th style={{ padding: '10px 20px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Invoice #</th>
                    <th style={{ padding: '10px 20px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Amount (₹)</th>
                    <th style={{ padding: '10px 20px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Days Outstanding</th>
                  </tr>
                </thead>
                <tbody>
                  {b.items.length === 0 && (
                    <tr><td colSpan={4} style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>No invoices in this bucket</td></tr>
                  )}
                  {b.items.map((inv: any) => (
                    <tr key={inv.id} style={{ borderBottom: '1px solid var(--cream2)' }}>
                      <td style={{ padding: '11px 20px' }}>{inv.customer_name || '—'}</td>
                      <td style={{ padding: '11px 20px', fontFamily: 'var(--mono)', fontSize: '12px', color: 'var(--blue)' }}>{inv.invoice_number || inv.id}</td>
                      <td style={{ padding: '11px 20px', textAlign: 'right', fontWeight: 600 }}>{fmt(inv.amount)}</td>
                      <td style={{ padding: '11px 20px', textAlign: 'right', color: bucketColors[bi], fontWeight: 600 }}>{getDays(inv)}d</td>
                    </tr>
                  ))}
                  {/* Total row */}
                  {b.items.length > 0 && (
                    <tr style={{ background: 'var(--cream2)', borderTop: '2px solid var(--card-border)' }}>
                      <td colSpan={2} style={{ padding: '10px 20px', fontWeight: 700, fontSize: '13px' }}>Total — {b.label}</td>
                      <td style={{ padding: '10px 20px', textAlign: 'right', fontWeight: 700, fontSize: '13px', color: bucketColors[bi] }}>{fmt(total)}</td>
                      <td style={{ padding: '10px 20px', textAlign: 'right', fontSize: '12px', color: 'var(--text-muted)' }}>{b.items.length} invoices</td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        );
      })}
    </div>
  );
};

// ─── GST Settings Tab (Phase 12) ─────────────────────────────────────────────
const GSTSettingsTab = () => {
  const { success, error: toastError } = useToast();
  const [form, setForm] = useState({
    gstin: '',
    trade_name: '',
    e_invoice_enabled: false,
    irn_api_username: '',
    irn_api_password: '',
    sandbox_mode: false,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    api.finance.getGSTNConfig()
      .then((data: any) => {
        setForm({
          gstin: data.gstin || '',
          trade_name: data.trade_name || '',
          e_invoice_enabled: !!data.e_invoice_enabled,
          irn_api_username: data.irn_api_username || '',
          irn_api_password: data.irn_api_password || '',
          sandbox_mode: !!data.sandbox_mode,
        });
      })
      .catch(() => { /* form stays empty */ })
      .finally(() => setLoading(false));
  }, []);

  const setF = (k: string, v: any) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.finance.updateGSTNConfig(form);
      success('GST settings saved');
    } catch { toastError('Failed to save GST settings'); }
    finally { setSaving(false); }
  };

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}>
      <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
    </div>
  );

  const inputStyle = { width: '100%', padding: '9px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', fontSize: '13px', boxSizing: 'border-box' as const };
  const labelStyle = { fontSize: '12px', fontWeight: 600 as const, display: 'block' as const, marginBottom: '6px' };

  return (
    <div style={{ maxWidth: '560px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ ...cardStyle, padding: '24px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
          <Settings size={18} style={{ color: 'var(--purple)' }} />
          <h3 style={{ fontSize: '15px', fontWeight: 700 }}>GST / GSTN Configuration</h3>
        </div>

        {/* GSTIN */}
        <div>
          <label style={labelStyle}>GSTIN</label>
          <input
            value={form.gstin}
            onChange={e => setF('gstin', e.target.value.toUpperCase().slice(0, 15))}
            maxLength={15}
            placeholder="22AAAAA0000A1Z5"
            style={{ ...inputStyle, fontFamily: 'var(--mono)', letterSpacing: '0.05em' }}
          />
          <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>15 characters max</p>
        </div>

        {/* Trade Name */}
        <div>
          <label style={labelStyle}>Trade Name</label>
          <input
            value={form.trade_name}
            onChange={e => setF('trade_name', e.target.value)}
            placeholder="Your Company Pvt. Ltd."
            style={inputStyle}
          />
        </div>

        {/* E-Invoice toggle */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'var(--cream)', borderRadius: '8px' }}>
          <div>
            <p style={{ fontWeight: 600, fontSize: '13px' }}>E-Invoice Enabled</p>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>Enable IRP/IRN generation for invoices above ₹5 Cr turnover</p>
          </div>
          <button
            onClick={() => setF('e_invoice_enabled', !form.e_invoice_enabled)}
            style={{
              width: '44px', height: '24px', borderRadius: '12px', border: 'none', cursor: 'pointer', flexShrink: 0,
              background: form.e_invoice_enabled ? 'var(--green)' : 'var(--text-muted)',
              position: 'relative', transition: 'background 0.2s',
            }}
          >
            <span style={{
              position: 'absolute', top: '3px', width: '18px', height: '18px', borderRadius: '50%', background: 'var(--bg)',
              left: form.e_invoice_enabled ? '23px' : '3px', transition: 'left 0.2s',
            }} />
          </button>
        </div>

        {/* IRN fields — only shown when e_invoice_enabled */}
        {form.e_invoice_enabled && (
          <>
            <div>
              <label style={labelStyle}>IRN API Username</label>
              <input
                value={form.irn_api_username}
                onChange={e => setF('irn_api_username', e.target.value)}
                placeholder="API username from NIC/GSP"
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>IRN API Password</label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={form.irn_api_password}
                  onChange={e => setF('irn_api_password', e.target.value)}
                  placeholder="API password"
                  style={{ ...inputStyle, paddingRight: '40px' }}
                />
                <button
                  onClick={() => setShowPassword(v => !v)}
                  style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
                  type="button"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
          </>
        )}

        {/* Sandbox mode toggle */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'var(--cream)', borderRadius: '8px' }}>
          <div>
            <p style={{ fontWeight: 600, fontSize: '13px' }}>Sandbox Mode</p>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>Use NIC sandbox environment for testing</p>
          </div>
          <button
            onClick={() => setF('sandbox_mode', !form.sandbox_mode)}
            style={{
              width: '44px', height: '24px', borderRadius: '12px', border: 'none', cursor: 'pointer', flexShrink: 0,
              background: form.sandbox_mode ? 'var(--amber)' : 'var(--text-muted)',
              position: 'relative', transition: 'background 0.2s',
            }}
          >
            <span style={{
              position: 'absolute', top: '3px', width: '18px', height: '18px', borderRadius: '50%', background: 'var(--bg)',
              left: form.sandbox_mode ? '23px' : '3px', transition: 'left 0.2s',
            }} />
          </button>
        </div>

        <button
          onClick={handleSave}
          disabled={saving}
          style={{ ...btnPrimary, justifyContent: 'center', padding: '11px 0' }}
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
          {saving ? 'Saving…' : 'Save GST Settings'}
        </button>
      </div>
    </div>
  );
};

// ─── TDS Tab (Phase 12) ───────────────────────────────────────────────────────
const TDSTab = () => {
  const [entries, setEntries] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [noData, setNoData] = useState(false);
  const { error: toastError } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setNoData(false);
    try {
      const data: any = await api.finance.listTDSEntries();
      const list = Array.isArray(data?.results) ? data.results : Array.isArray(data) ? data : [];
      setEntries(list);
    } catch (e: any) {
      // 404 or any error → show empty state gracefully
      setNoData(true);
      if (e?.response?.status !== 404) {
        toastError('Failed to load TDS data');
      }
    } finally {
      setLoading(false);
    }
  }, [toastError]);

  useEffect(() => { load(); }, [load]);

  const skeleton = Array.from({ length: 5 });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Users size={16} style={{ color: 'var(--purple)' }} />
          <span style={{ fontWeight: 700, fontSize: '14px' }}>TDS Entries</span>
        </div>
        <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
      </div>

      {loading ? (
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream2)' }}>
              <tr>
                {['Vendor/Customer', 'PAN', 'Section', 'TDS Amount (₹)', 'Deducted Date', 'Due Date'].map(h => (
                  <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {skeleton.map((_, i) => (
                <tr key={i} style={{ borderBottom: '1px solid var(--cream2)' }}>
                  {Array.from({ length: 6 }).map((__, j) => (
                    <td key={j} style={{ padding: '14px 16px' }}>
                      <div style={{ height: '12px', borderRadius: '4px', background: 'var(--cream2)', width: j === 3 ? '80px' : '120px', animation: 'pulse 1.5s ease-in-out infinite' }} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : noData || entries.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: '64px 0' }}>
          <Receipt size={32} style={{ color: 'var(--text-muted)', marginBottom: '12px' }} />
          <p style={{ fontWeight: 600, fontSize: '15px', marginBottom: '6px' }}>No TDS data available</p>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            {noData ? 'TDS entries endpoint returned no data or is not configured.' : 'No TDS entries found for this account.'}
          </p>
        </div>
      ) : (
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream2)' }}>
              <tr>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Vendor/Customer</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>PAN</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Section</th>
                <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>TDS Amount (₹)</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Deducted Date</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Due Date</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e: any, i: number) => (
                <tr key={e.id || i} style={{ borderBottom: '1px solid var(--cream2)' }}>
                  <td style={{ padding: '12px 16px', fontWeight: 500 }}>{e.vendor_name || e.customer_name || '—'}</td>
                  <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px', letterSpacing: '0.05em' }}>{e.pan || '—'}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '5px', background: 'rgba(200,64,10,0.1)', color: 'var(--purple)' }}>
                      {e.section || '—'}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 700, color: 'var(--blue)' }}>{fmt(e.tds_amount || e.amount || 0)}</td>
                  <td style={{ padding: '12px 16px', fontSize: '12px', color: 'var(--text-muted)' }}>{fmtDate(e.deducted_date || e.deduction_date)}</td>
                  <td style={{ padding: '12px 16px', fontSize: '12px', color: 'var(--text-muted)' }}>{fmtDate(e.due_date)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ─── Main component ───────────────────────────────────────────────────────────
export default function Finance() {
  const [activeTab, setActiveTab] = useState<FinanceTab>('invoices');

  const tabs: { id: FinanceTab; label: string; icon: any }[] = [
    { id: 'invoices',         label: 'Invoices', icon: FileText },
    { id: 'payments',         label: 'Payments', icon: Wallet },
    { id: 'reconciliation',   label: 'Carrier Recon', icon: BarChart2 },
    { id: 'tax',              label: 'Tax Rules', icon: Percent },
    { id: 'settlements',      label: 'Settlements', icon: IndianRupee },
    { id: 'cod',              label: 'COD Recon', icon: Truck },
    { id: 'settlement_files', label: 'Settlement Files', icon: FileSpreadsheet },
    { id: 'gst_returns',      label: 'GST Returns', icon: ScrollText },
    { id: 'einvoice_queue',   label: 'E-Invoice Queue', icon: AlertTriangle },
    { id: 'ar_aging',         label: 'AR Aging', icon: Clock },
    { id: 'gst_settings',     label: 'GST Settings', icon: Settings },
    { id: 'tds',              label: 'TDS', icon: Users },
  ];

  return (
    <div className="animate-fade-in">
      <div className="nx-page-head">
        <div>
          <div className="nx-page-title">Finance</div>
          <div className="nx-page-sub">Invoices, GST returns, IRN e-invoicing, settlements and reconciliations</div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: '4px', marginBottom: '24px', background: 'var(--bg-secondary)', borderRadius: '10px', padding: '4px', width: 'fit-content', flexWrap: 'wrap' }}>
        {tabs.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{ padding: '10px 16px', borderRadius: '8px', border: 'none', fontSize: '12px', fontWeight: 600, cursor: 'pointer', background: activeTab === tab.id ? 'var(--purple)' : 'transparent', color: activeTab === tab.id ? '#fff' : 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <tab.icon size={14} />
            {tab.label}
          </button>
        ))}
      </div>
      {activeTab === 'invoices'         && <InvoicesTab />}
      {activeTab === 'payments'         && <PaymentsTab />}
      {activeTab === 'reconciliation'   && <ReconciliationTab />}
      {activeTab === 'tax'              && <TaxTab />}
      {activeTab === 'settlements'      && <SettlementsTab />}
      {activeTab === 'cod'              && <CodTab />}
      {activeTab === 'settlement_files' && <SettlementFilesTab />}
      {activeTab === 'gst_returns'      && <GSTReturnsTab />}
      {activeTab === 'einvoice_queue'   && <EInvoiceQueueTab />}
      {activeTab === 'ar_aging'         && <ARAgingTab />}
      {activeTab === 'gst_settings'     && <GSTSettingsTab />}
      {activeTab === 'tds'              && <TDSTab />}
    </div>
  );
}
