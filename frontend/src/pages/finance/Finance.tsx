import React, { useState, useEffect, useCallback } from 'react';
import { DollarSign, FileText, CreditCard, BarChart2, Download, CheckCircle, AlertTriangle, RefreshCw, Loader2, TrendingUp, Receipt, ChevronDown, ChevronUp } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

type FinanceTab = 'invoices' | 'payments' | 'reconciliation';

const fmt = (n: any) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDate = (d: any) => d ? new Date(d).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—';

const cardStyle = { background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)' };
const btnPrimary = { padding: '8px 14px', background: 'var(--orange)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' };
const btnSecondary = { padding: '8px 14px', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' };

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
  };
  const style = map[status] || { bg: 'var(--text-muted)', color: '#fff' };
  return <span style={{ fontSize: '11px', fontWeight: 600, padding: '3px 10px', borderRadius: '20px', background: style.bg, color: style.color }}>{status}</span>;
};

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
        api.finance.getInvoiceStats().catch(() => ({})),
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
          { label: 'Total Invoiced', value: fmt(stats.totalInvoiced || 0), icon: Receipt, color: 'var(--blue)' },
          { label: 'GST Collected', value: fmt(stats.totalGst || 0), icon: TrendingUp, color: 'var(--green)' },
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
            <button style={{ ...btnPrimary, background: 'var(--blue)' }}>
              <Download size={13} /> Download ({selected.size})
            </button>
          )}
          <div style={{ width: '1px', height: '20px', background: 'var(--card-border)', margin: '0 4px' }} />
          {['ALL', 'ISSUED', 'PAID', 'OVERDUE'].map(s => (
            <button key={s} onClick={() => setStatusFilter(s)} style={{
              padding: '6px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 600,
              background: statusFilter === s ? 'var(--orange)' : 'var(--cream-2)',
              color: statusFilter === s ? '#fff' : 'var(--text-secondary)', border: 'none', cursor: 'pointer'
            }}>{s}</button>
          ))}
        </div>
        <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{filteredInvoices.length} invoices</span>
      </div>

      {/* Table */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}>
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} />
        </div>
      ) : (
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream-2)' }}>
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
                  <tr style={{ borderBottom: '1px solid var(--cream-2)' }}>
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
      const data = await api.payments.getPayments().catch(() => ({ results: [] }));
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

  const methodColors: Record<string, string> = { RAZORPAY: 'var(--blue)', CASHFREE: 'var(--cyan)', PHONEPE: 'var(--purple)', COD: 'var(--orange)', UPI: 'var(--green)', CARD: 'var(--indigo)' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>
        {[
          { label: 'Total Collected', value: fmt(totalCollected), color: 'var(--green)' },
          { label: 'COD Pending', value: fmt(codPending), color: 'var(--orange)' },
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
              background: methodFilter === m ? (methodColors[m] || 'var(--orange)') : 'var(--cream-2)',
              color: methodFilter === m ? '#fff' : 'var(--text-secondary)', border: 'none', cursor: 'pointer'
            }}>{m}</button>
          ))}
        </div>
        <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} /></div>
      ) : (
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream-2)' }}>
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
                <tr key={p.id} style={{ borderBottom: '1px solid var(--cream-2)' }}>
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
  const { success, error: toastError } = useToast();
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.finance.getReconciliation().catch(() => ({ results: [] }));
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
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} /></div>
      ) : records.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: '64px 0' }}>
          <CheckCircle size={32} style={{ color: 'var(--green)', marginBottom: '12px' }} />
          <p style={{ fontWeight: 600 }}>All clear</p>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>No reconciliation records found.</p>
        </div>
      ) : (
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream-2)' }}>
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
                <tr key={rec.id} style={{ borderBottom: '1px solid var(--cream-2)', background: ['DISCREPANCY', 'PENDING'].includes(rec.status) ? 'rgba(239,68,68,0.03)' : undefined }}>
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

// ─── Main component ───────────────────────────────────────────────────────────
export default function Finance() {
  const [activeTab, setActiveTab] = useState<FinanceTab>('invoices');

  const tabs: { id: FinanceTab; label: string; icon: React.ReactNode }[] = [
    { id: 'invoices', label: 'Invoices', icon: <FileText size={16} /> },
    { id: 'payments', label: 'Payments', icon: <CreditCard size={16} /> },
    { id: 'reconciliation', label: 'Reconciliation', icon: <BarChart2 size={16} /> },
  ];

  return (
    <div className="animate-fade-in">
      <div style={{ display: 'flex', gap: '4px', marginBottom: '24px', background: 'var(--card-bg)', borderRadius: '10px', padding: '4px', width: 'fit-content' }}>
        {tabs.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 20px', borderRadius: '8px', border: 'none', fontSize: '13px', fontWeight: 600, cursor: 'pointer', background: activeTab === tab.id ? 'var(--orange)' : 'transparent', color: activeTab === tab.id ? '#fff' : 'var(--text-secondary)' }}>
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>
      {activeTab === 'invoices' && <InvoicesTab />}
      {activeTab === 'payments' && <PaymentsTab />}
      {activeTab === 'reconciliation' && <ReconciliationTab />}
    </div>
  );
}
