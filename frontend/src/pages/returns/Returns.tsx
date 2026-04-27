import React, { useState, useEffect, useCallback } from 'react';
import { RotateCcw, CheckCircle, XCircle, AlertTriangle, ClipboardCheck, RefreshCw, IndianRupee, Search, PackageOpen, FileText, Loader2, Tag, Warehouse, Printer, CreditCard } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import { QCGradeBadge } from '../../components/ui/AIBadge';

type ReturnsTab = 'dashboard' | 'requests' | 'qc' | 'refunds' | 'policies';

const fmt = (n: any) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const fmtDate = (d: any) => d ? new Date(d).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—';

const cardStyle = { background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)' };
const btnPrimary = { padding: '8px 14px', background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' };
const btnSecondary = { padding: '8px 14px', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' };

const StatusBadge = ({ status }: { status: string }) => {
  const map: Record<string, { bg: string; color: string }> = {
    'Requested': { bg: 'var(--blue)', color: '#fff' },
    'Approved': { bg: 'var(--purple)', color: '#fff' },
    'Received': { bg: 'var(--lemon)', color: '#fff' },
    'QC Pending': { bg: 'var(--lemon)', color: '#fff' },
    'QC Passed': { bg: 'var(--green)', color: '#fff' },
    'QC Failed': { bg: 'var(--red)', color: '#fff' },
    'Refunded': { bg: 'var(--text-muted)', color: '#fff' },
    'Rejected': { bg: 'var(--red)', color: '#fff' },
  };
  const style = map[status] || { bg: 'var(--text-muted)', color: '#fff' };
  return <span style={{ fontSize: '11px', fontWeight: 600, padding: '3px 10px', borderRadius: '20px', background: style.bg, color: style.color }}>{status}</span>;
};

// ─── Dashboard Tab ────────────────────────────────────────────────────────────
const DashboardTab = () => {
  const [returns, setReturns] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.returns.getReturns().catch(() => ({ results: [] }));
      setReturns(Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const stats = {
    active: returns.filter((r: any) => !['Refunded', 'Rejected', 'Restocked'].includes(r.status)).length,
    qcPending: returns.filter((r: any) => r.status === 'Received' || r.status === 'QC Pending').length,
    refundedValue: returns.filter((r: any) => r.status === 'Refunded').reduce((acc: number, r: any) => acc + (r.refund_amount || 0), 0),
    pendingApproval: returns.filter((r: any) => r.status === 'Requested').length,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px' }}>
        {[
          { label: 'Active Returns', value: stats.active, icon: RotateCcw, color: 'var(--blue)' },
          { label: 'Pending QC', value: stats.qcPending, icon: ClipboardCheck, color: 'var(--amber)' },
          { label: 'Refunded (MTD)', value: fmt(stats.refundedValue), icon: IndianRupee, color: 'var(--green)' },
          { label: 'Pending Approval', value: stats.pendingApproval, icon: AlertTriangle, color: 'var(--purple)' },
        ].map((s, i) => (
          <div key={i} style={{ ...cardStyle, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: `${s.color}15`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <s.icon size={18} style={{ color: s.color }} />
            </div>
            <div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{s.label}</p>
              <p style={{ fontSize: '18px', fontWeight: 700, color: s.color }}>{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      {loading ? <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} /></div> : (
        <div style={{ ...cardStyle, padding: '20px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '16px' }}>Recent Returns</h3>
          {returns.slice(0, 5).map((r: any) => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid var(--cream2)' }}>
              <div>
                <p style={{ fontWeight: 600 }}>{r.rma_number || r.id.slice(0, 8)}</p>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{r.customer_name || r.customer?.name || 'Unknown'}</p>
              </div>
              <StatusBadge status={r.status} />
            </div>
          ))}
          {returns.length === 0 && <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '24px 0' }}>No returns yet</p>}
        </div>
      )}
    </div>
  );
};

// ─── Requests Tab ─────────────────────────────────────────────────────────────
const RequestsTab = () => {
  const { success, error: toastError } = useToast();
  const [returns, setReturns] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [qcGradeTarget, setQcGradeTarget] = useState<any>(null);
  const [refundTarget, setRefundTarget] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.returns.getReturns().catch(() => ({ results: [] }));
      setReturns(Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleApprove = async (id: string) => {
    try {
      await api.returns.updateReturn(id, { status: 'APPROVED' });
      success('Return approved');
      load();
    } catch (e: any) {
      toastError(e.message || 'Failed to approve');
    }
  };

  // P9-C: Generate Label — open URL in new tab, show tracking number
  const handleGenerateLabel = async (id: string) => {
    try {
      const res: any = await api.returns.generateLabel(id);
      if (res?.label_url) {
        window.open(res.label_url, '_blank');
      }
      const tracking = res?.tracking_number ? ` · Tracking: ${res.tracking_number}` : '';
      success(`Label generated${tracking}`);
      load();
    } catch (e: any) {
      toastError(e.message || 'Failed to generate label');
    }
  };

  const handleMarkReceived = async (id: string) => {
    try {
      await (api.returns as any).markReceived(id);
      success('Marked as received');
      load();
    } catch (e: any) {
      toastError(e.message || 'Failed to mark received');
    }
  };

  const filtered = statusFilter === 'ALL' ? returns : returns.filter((r: any) => r.status === statusFilter);

  return (
    <>
      {qcGradeTarget && (
        <QCGradeModal
          record={qcGradeTarget}
          onClose={() => setQcGradeTarget(null)}
          onSuccess={() => { setQcGradeTarget(null); load(); }}
        />
      )}
      {refundTarget && (
        <RefundModal
          record={refundTarget}
          onClose={() => setRefundTarget(null)}
          onSuccess={() => { setRefundTarget(null); load(); }}
        />
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '6px' }}>
            {['ALL', 'Requested', 'Approved', 'Received', 'RETURN_INITIATED'].map(s => (
              <button key={s} onClick={() => setStatusFilter(s)} style={{
                padding: '6px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 600,
                background: statusFilter === s ? 'var(--purple)' : 'var(--bg-secondary)',
                color: statusFilter === s ? '#fff' : 'var(--text-secondary)', border: 'none', cursor: 'pointer'
              }}>{s}</button>
            ))}
          </div>
          <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
        </div>

        {loading ? <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} /></div> : (
          <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
            <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
              <thead style={{ background: 'var(--cream2)' }}>
                <tr>
                  <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>RMA ID</th>
                  <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Customer</th>
                  <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Order</th>
                  <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Reason</th>
                  <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Status</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', padding: '48px 0', color: 'var(--text-muted)' }}>No return requests</td></tr>}
                {filtered.map((r: any) => (
                  <tr key={r.id} style={{ borderBottom: '1px solid var(--cream2)' }}>
                    <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px', fontWeight: 600 }}>{r.rma_number || r.id.slice(0, 8)}</td>
                    <td style={{ padding: '12px 16px', color: 'var(--text-primary)' }}>{r.customer_name || r.customer?.name || '—'}</td>
                    <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>{r.order_number || '—'}</td>
                    <td style={{ padding: '12px 16px', color: 'var(--text-secondary)', fontSize: '12px' }}>{r.reason || 'N/A'}</td>
                    <td style={{ padding: '12px 16px' }}><StatusBadge status={r.status} /></td>
                    <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                        {r.status === 'Requested' && (
                          <button onClick={() => handleApprove(r.id)} style={{ ...btnPrimary, padding: '6px 12px', fontSize: '12px' }}>Approve</button>
                        )}
                        {/* P9-C: Generate Label for RETURN_INITIATED */}
                        {r.status === 'RETURN_INITIATED' && (
                          <button onClick={() => handleGenerateLabel(r.id)} style={{ ...btnSecondary, padding: '6px 12px', fontSize: '12px' }}>
                            <Printer size={12} /> Generate Label
                          </button>
                        )}
                        {/* P9-B: Process Refund for APPROVED */}
                        {r.status === 'APPROVED' && (
                          <button onClick={() => setRefundTarget(r)} style={{ ...btnPrimary, padding: '6px 12px', fontSize: '12px', background: 'var(--green)' }}>
                            <CreditCard size={12} /> Process Refund
                          </button>
                        )}
                        {/* P9-A: Grade QC for RECEIVED */}
                        {(r.status === 'RECEIVED' || r.status === 'Received') && (
                          <button onClick={() => setQcGradeTarget(r)} style={{ ...btnPrimary, padding: '6px 12px', fontSize: '12px', background: 'var(--amber)' }}>
                            <ClipboardCheck size={12} /> Grade QC
                          </button>
                        )}
                        {r.status === 'PICKED_UP' && (
                          <button onClick={() => handleMarkReceived(r.id)} style={{ ...btnPrimary, padding: '6px 12px', fontSize: '12px', background: 'var(--teal)' }}>Mark Received</button>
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
    </>
  );
};

// ─── QCGradeModal (P9-A) ─────────────────────────────────────────────────────
const QC_CONDITIONS = ['LIKE_NEW', 'GOOD', 'FAIR', 'DAMAGED', 'UNSELLABLE'] as const;
type QCCondition = typeof QC_CONDITIONS[number];

const QCGradeModal = ({ record, onClose, onSuccess }: { record: any; onClose: () => void; onSuccess: (condition: QCCondition) => void }) => {
  const { success, error: toastError } = useToast();
  const [condition, setCondition] = useState<QCCondition>('GOOD');
  const [canRelist, setCanRelist] = useState(false);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await (api.returns as any).qcGradeFull(record.id, { condition, can_relist: canRelist, notes });
      success('QC grade submitted');
      onSuccess(condition);
    } catch (e: any) {
      toastError(e.message || 'Failed to submit QC grade');
    } finally {
      setSubmitting(false);
    }
  };

  const conditionColors: Record<QCCondition, string> = {
    LIKE_NEW: 'var(--green)', GOOD: 'var(--teal)', FAIR: 'var(--amber)',
    DAMAGED: 'var(--purple)', UNSELLABLE: 'var(--red)',
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
      <div role="dialog" aria-modal={true} style={{ ...cardStyle, padding: '24px', width: '440px', maxWidth: '90vw' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Grade QC — {record.rma_number || record.id?.slice(0, 8)}</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '20px', lineHeight: 1 }}>×</button>
        </div>

        <div style={{ marginBottom: '16px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '8px' }}>Condition</label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {QC_CONDITIONS.map(c => (
              <label key={c} style={{
                display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px',
                borderRadius: '8px', cursor: 'pointer',
                border: `1px solid ${condition === c ? conditionColors[c] : 'var(--card-border)'}`,
                background: condition === c ? `${conditionColors[c]}12` : 'transparent',
              }}>
                <input type="radio" name="qc-condition" checked={condition === c} onChange={() => setCondition(c)} style={{ accentColor: conditionColors[c] }} />
                <span style={{ fontSize: '13px', fontWeight: condition === c ? 600 : 400, color: condition === c ? conditionColors[c] : 'var(--text-primary)' }}>{c.replace('_', ' ')}</span>
              </label>
            ))}
          </div>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', cursor: 'pointer', fontSize: '13px' }}>
          <input type="checkbox" checked={canRelist} onChange={e => setCanRelist(e.target.checked)} />
          Can relist this item
        </label>

        <div style={{ marginBottom: '20px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Notes</label>
          <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Add inspection notes..." rows={3} style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', resize: 'vertical', boxSizing: 'border-box' }} />
        </div>

        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={btnSecondary}>Cancel</button>
          <button onClick={handleSubmit} disabled={submitting} style={{ ...btnPrimary, opacity: submitting ? 0.7 : 1 }}>
            {submitting ? <Loader2 size={13} className="animate-spin" /> : <ClipboardCheck size={13} />}
            Submit Grade
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── RefundModal (P9-B) ───────────────────────────────────────────────────────
const REFUND_METHODS = ['ORIGINAL_PAYMENT', 'STORE_CREDIT', 'BANK_TRANSFER'] as const;
type RefundMethod = typeof REFUND_METHODS[number];

const RefundModal = ({ record, onClose, onSuccess }: { record: any; onClose: () => void; onSuccess: () => void }) => {
  const { success, error: toastError } = useToast();
  const prefillAmount = record.order_value_paise ? record.order_value_paise / 100 : (record.refund_amount || 0);
  const [refundMethod, setRefundMethod] = useState<RefundMethod>('ORIGINAL_PAYMENT');
  const [amount, setAmount] = useState<string>(String(prefillAmount));
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    const amountNum = parseFloat(amount);
    if (!amountNum || amountNum <= 0) { toastError('Enter a valid amount'); return; }
    setSubmitting(true);
    try {
      await (api.returns as any).refund(record.id, {
        refund_method: refundMethod,
        amount_paise: Math.round(amountNum * 100),
        reason: reason || undefined,
      });
      success('Refund initiated');
      onSuccess();
    } catch (e: any) {
      toastError(e.message || 'Failed to initiate refund');
    } finally {
      setSubmitting(false);
    }
  };

  const methodLabels: Record<RefundMethod, string> = {
    ORIGINAL_PAYMENT: 'Original Payment Method',
    STORE_CREDIT: 'Store Credit',
    BANK_TRANSFER: 'Bank Transfer',
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
      <div role="dialog" aria-modal={true} style={{ ...cardStyle, padding: '24px', width: '420px', maxWidth: '90vw' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Process Refund — {record.rma_number || record.id?.slice(0, 8)}</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '20px', lineHeight: 1 }}>×</button>
        </div>

        <div style={{ marginBottom: '16px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '8px' }}>Refund Method</label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {REFUND_METHODS.map(m => (
              <label key={m} style={{
                display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px',
                borderRadius: '8px', cursor: 'pointer',
                border: `1px solid ${refundMethod === m ? 'var(--purple)' : 'var(--card-border)'}`,
                background: refundMethod === m ? 'var(--purple-soft)' : 'transparent',
              }}>
                <input type="radio" name="refund-method" checked={refundMethod === m} onChange={() => setRefundMethod(m)} style={{ accentColor: 'var(--purple)' }} />
                <span style={{ fontSize: '13px', fontWeight: refundMethod === m ? 600 : 400 }}>{methodLabels[m]}</span>
              </label>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: '16px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Amount (₹)</label>
          <input type="number" value={amount} onChange={e => setAmount(e.target.value)} min="0" step="0.01"
            style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '14px', fontWeight: 600, boxSizing: 'border-box' }} />
        </div>

        <div style={{ marginBottom: '20px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Reason <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(optional)</span></label>
          <textarea value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason for refund..." rows={2} style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', resize: 'vertical', boxSizing: 'border-box' }} />
        </div>

        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={btnSecondary}>Cancel</button>
          <button onClick={handleSubmit} disabled={submitting} style={{ ...btnPrimary, background: 'var(--green)', opacity: submitting ? 0.7 : 1 }}>
            {submitting ? <Loader2 size={13} className="animate-spin" /> : <CreditCard size={13} />}
            Initiate Refund
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── QC Grade Suggestion ─────────────────────────────────────────────────────
function QCGradeSuggestion({ returnId, onApply }: { returnId: string; onApply: (grade: string) => void }) {
  const [suggestion, setSuggestion] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    setSuggestion(null);
    api.zeron.submitTask({
      task_type: 'qc_grade_suggest',
      input_json: { return_id: returnId },
    }).then(async (res: any) => {
      setTimeout(async () => {
        try {
          const task: any = await api.zeron.getTask(res.task_id);
          if (task.status === 'COMPLETED') setSuggestion(task.output_json);
        } catch { /* ignore */ }
        setLoading(false);
      }, 1500);
    }).catch(() => setLoading(false));
  }, [returnId]);

  if (loading) return (
    <div style={{ fontSize: '11px', color: 'var(--text-muted)', padding: '8px 0', display: 'flex', alignItems: 'center', gap: '6px' }}>
      <Loader2 size={12} className="animate-spin" /> ✨ Analysing return images...
    </div>
  );
  if (!suggestion) return null;

  const gradeColors: Record<string, string> = { A: '#22c55e', B: '#eab308', C: '#ef4444' };

  return (
    <div style={{
      padding: '10px 12px', background: 'rgba(200,64,10,0.06)',
      border: '1px solid rgba(200,64,10,0.2)', borderRadius: '8px',
      marginBottom: '12px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
        <QCGradeBadge suggestedGrade={suggestion.grade} confidence={suggestion.confidence} size="sm" />
      </div>
      {suggestion.rationale && (
        <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '8px', lineHeight: 1.5 }}>
          {suggestion.rationale}
        </div>
      )}
      <button
        onClick={() => onApply(suggestion.grade)}
        style={{
          padding: '5px 12px',
          background: gradeColors[suggestion.grade] || 'var(--purple)',
          color: '#fff', border: 'none', borderRadius: '5px',
          fontSize: '11px', fontWeight: 600, cursor: 'pointer',
        }}
      >Apply Grade {suggestion.grade}</button>
      <span style={{ fontSize: '10px', color: 'var(--text-muted)', marginLeft: '8px' }}>or grade manually below</span>
    </div>
  );
}

// ─── QC Tab ───────────────────────────────────────────────────────────────────
const QcTab = () => {
  const { success, error: toastError } = useToast();
  const [returns, setReturns] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [qcForm, setQcForm] = useState({ condition: 'A', notes: '' });
  // P9-D: restock prompt state
  const [restockPrompt, setRestockPrompt] = useState<{ record: any } | null>(null);
  const [restocking, setRestocking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.returns.getReturns().catch(() => ({ results: [] }));
      setReturns(Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // P9-D: confirm restock to warehouse
  const handleRestock = async () => {
    if (!restockPrompt) return;
    setRestocking(true);
    try {
      await api.inventory.adjust({
        variant_id: restockPrompt.record.variant_id,
        quantity: 1,
        reason: 'RETURN_RESTOCK',
        reference: String(restockPrompt.record.id),
      } as any);
      success('Stock restocked successfully');
      setRestockPrompt(null);
    } catch (e: any) {
      toastError(e.message || 'Failed to restock');
    } finally {
      setRestocking(false);
    }
  };

  const handleQCSubmit = async (decision: 'Pass' | 'Fail') => {
    if (!selected) return;
    try {
      const grade = (['A', 'B', 'C'].includes(qcForm.condition) ? qcForm.condition : 'C') as 'A' | 'B' | 'C';
      await api.returns.qcGrade(selected.id, { grade, notes: qcForm.notes });
      success(`QC ${decision.toLowerCase()}ed`);
      // P9-D: after pass with Grade A (Good/Like-New equivalent), prompt restock
      if (decision === 'Pass' && (qcForm.condition === 'A')) {
        setRestockPrompt({ record: selected });
      }
      setSelected(null);
      setQcForm({ condition: 'A', notes: '' });
      load();
    } catch (e: any) {
      toastError(e.message || 'Failed to submit QC');
    }
  };

  const qcQueue = returns.filter((r: any) => ['Received', 'QC Pending'].includes(r.status));

  return (
    <>
      {/* P9-D: Restock prompt after QC grade LIKE_NEW / GOOD (Grade A) */}
      {restockPrompt && (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '14px 20px', marginBottom: '16px',
          background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.3)',
          borderRadius: '10px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Warehouse size={18} style={{ color: 'var(--green)' }} />
            <div>
              <p style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                Restock to warehouse?
              </p>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                Item {restockPrompt.record.rma_number || restockPrompt.record.id?.slice(0, 8)} passed QC — add 1 unit back to inventory
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={() => setRestockPrompt(null)} style={btnSecondary}>Dismiss</button>
            <button onClick={handleRestock} disabled={restocking} style={{ ...btnPrimary, background: 'var(--green)', opacity: restocking ? 0.7 : 1 }}>
              {restocking ? <Loader2 size={13} className="animate-spin" /> : <Warehouse size={13} />}
              Confirm Restock
            </button>
          </div>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '16px' }}>
      <div style={{ ...cardStyle, padding: '16px 20px' }}>
        <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '12px' }}>QC Queue ({qcQueue.length})</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {qcQueue.map((r: any) => (
            <button type="button" key={r.id} onClick={() => setSelected(r)} style={{
              padding: '12px', borderRadius: '8px', cursor: 'pointer', width: '100%',
              textAlign: 'left', border: `1px solid ${selected?.id === r.id ? 'var(--purple)' : 'var(--border-light)'}`,
              background: selected?.id === r.id ? 'var(--purple-soft)' : 'transparent',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontFamily: 'var(--mono)', fontSize: '12px', fontWeight: 600 }}>{r.rma_number || r.id.slice(0, 8)}</span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{fmtDate(r.created_at)}</span>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>{r.customer_name || r.customer?.name}</p>
            </button>
          ))}
          {qcQueue.length === 0 && <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-muted)' }}><PackageOpen size={32} style={{ marginBottom: '8px', opacity: 0.5 }} /><p style={{ fontSize: '12px' }}>No items pending QC</p></div>}
        </div>
      </div>

      <div style={{ ...cardStyle, padding: '20px' }}>
        {selected ? (
          <div>
            <div style={{ marginBottom: '20px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Quality Check: {selected.rma_number || selected.id.slice(0, 8)}</h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Order: {selected.order_number}</p>
            </div>

            <QCGradeSuggestion
              returnId={selected.id}
              onApply={(grade) => setQcForm(f => ({ ...f, condition: grade }))}
            />

            <div style={{ marginBottom: '20px' }}>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '8px', display: 'block' }}>Item Condition</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {[
                  { value: 'A', label: 'Grade A — Good (Restock)' },
                  { value: 'B', label: 'Grade B — Minor Defect (Discount)' },
                  { value: 'C', label: 'Grade C — Damaged (Scrap)' },
                ].map(opt => (
                  <label key={opt.value} style={{
                    padding: '12px', borderRadius: '8px', border: `1px solid ${qcForm.condition === opt.value ? 'var(--purple)' : 'var(--border-light)'}`,
                    background: qcForm.condition === opt.value ? 'var(--purple-soft)' : 'transparent', cursor: 'pointer'
                  }}>
                    <input type="radio" name="condition" checked={qcForm.condition === opt.value} onChange={() => setQcForm({ ...qcForm, condition: opt.value })} style={{ marginRight: '8px' }} />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>

            <div style={{ marginBottom: '20px' }}>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '8px', display: 'block' }}>QC Notes</label>
              <textarea value={qcForm.notes} onChange={e => setQcForm({ ...qcForm, notes: e.target.value })} placeholder="Describe condition..." style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', minHeight: '80px', resize: 'vertical' }} />
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => handleQCSubmit('Fail')} style={{ ...btnPrimary, background: 'var(--red)' }}>Reject Return</button>
              <button onClick={() => handleQCSubmit('Pass')} style={{ ...btnPrimary, background: 'var(--green)' }}>Pass & Restock</button>
            </div>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '64px 0', color: 'var(--text-muted)' }}>
            <PackageOpen size={48} style={{ marginBottom: '16px', opacity: 0.3 }} />
            <p>Select a return from the queue to start QC</p>
          </div>
        )}
      </div>
    </div>
    </>
  );
};

// ─── Refunds Tab ──────────────────────────────────────────────────────────────
const RefundsTab = () => {
  const { success, error: toastError } = useToast();
  const [returns, setReturns] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.returns.getReturns().catch(() => ({ results: [] }));
      setReturns(Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleProcessRefund = async (id: string) => {
    try {
      await api.returns.processRefund(id);
      success('Refund processed');
      load();
    } catch (e: any) {
      toastError(e.message || 'Failed to process refund');
    }
  };

  const pendingRefunds = returns.filter((r: any) => r.status === 'QC Passed');
  const totalPending = pendingRefunds.reduce((s: number, r: any) => s + (r.refund_amount || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Total Pending: <strong style={{ color: 'var(--text-primary)' }}>{fmt(totalPending)}</strong></p>
        <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
      </div>

      {loading ? <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} /></div> : (
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream2)' }}>
              <tr>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>RMA ID</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Customer</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>QC Status</th>
                <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Amount</th>
                <th style={{ padding: '12px 16px', textAlign: 'center', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {pendingRefunds.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center', padding: '48px 0', color: 'var(--text-muted)' }}>No refunds pending</td></tr>}
              {pendingRefunds.map((r: any) => (
                <tr key={r.id} style={{ borderBottom: '1px solid var(--cream2)' }}>
                  <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px', fontWeight: 600 }}>{r.rma_number || r.id.slice(0, 8)}</td>
                  <td style={{ padding: '12px 16px', color: 'var(--text-primary)' }}>{r.customer_name || r.customer?.name || '—'}</td>
                  <td style={{ padding: '12px 16px' }}><StatusBadge status={r.status} /></td>
                  <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 600 }}>{fmt(r.refund_amount)}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                    <button onClick={() => handleProcessRefund(r.id)} style={{ ...btnPrimary, background: 'var(--green)', padding: '6px 12px', fontSize: '12px' }}>Process Refund</button>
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

// ─── Policies Tab ─────────────────────────────────────────────────────────────
const PoliciesTab = () => {
  const [policies, setPolicies] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api.returns.getReturnPolicies().then(d => setPolicies((d as any).results || [])).catch(() => {}).finally(() => setLoading(false));
  }, []);
  return (
    <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', overflow: 'hidden' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ background: 'rgba(0,0,0,0.02)' }}>
            {['Reason', 'Window (days)', 'Grade B Refund %', 'Allow Exchange', 'Active'].map(h => (
              <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading && <tr><td colSpan={5} style={{ textAlign: 'center', padding: '48px' }}><div style={{ width: '20px', height: '20px', border: '2px solid var(--purple)', borderTopColor: 'transparent', borderRadius: '50%' }} className="animate-spin mx-auto" /></td></tr>}
          {!loading && policies.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>No return policies configured</td></tr>}
          {!loading && policies.map(p => (
            <tr key={p.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
              <td style={{ padding: '12px 16px', fontSize: '13px', fontWeight: 600 }}>{p.reason}</td>
              <td style={{ padding: '12px 16px', fontSize: '13px' }}>{p.return_window_days || p.window_days || '—'}</td>
              <td style={{ padding: '12px 16px', fontSize: '13px' }}>{p.grade_b_refund_pct !== undefined ? `${p.grade_b_refund_pct}%` : '—'}</td>
              <td style={{ padding: '12px 16px' }}><span style={{ fontSize: '11px', fontWeight: 700, color: p.allow_exchange ? 'var(--green)' : 'var(--text-muted)' }}>{p.allow_exchange ? '✓ Yes' : '✗ No'}</span></td>
              <td style={{ padding: '12px 16px' }}><span style={{ fontSize: '11px', fontWeight: 700, color: p.is_active ? 'var(--green)' : 'var(--text-muted)' }}>{p.is_active ? '● Active' : '○ Inactive'}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

// ─── Main component ───────────────────────────────────────────────────────────
export default function Returns() {
  const [activeTab, setActiveTab] = useState<ReturnsTab>('dashboard');
  const [analytics, setAnalytics] = useState<any>(null);
  useEffect(() => {
    api.returns.getAnalytics().then(setAnalytics).catch(() => {});
  }, []);

  const tabs: { id: ReturnsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <FileText size={16} /> },
    { id: 'requests',  label: 'Requests',  icon: <RotateCcw size={16} /> },
    { id: 'qc',        label: 'QC Station', icon: <ClipboardCheck size={16} /> },
    { id: 'refunds',   label: 'Refunds',   icon: <IndianRupee size={16} /> },
    { id: 'policies',  label: 'Policies',  icon: <CheckCircle size={16} /> },
  ];

  return (
    <div className="animate-fade-in">
      <div className="nx-page-head">
        <div>
          <div className="nx-page-title">Returns</div>
          <div className="nx-page-sub">RMA requests, QC grading, and refund processing</div>
        </div>
      </div>
      {analytics ? (
        <div className="nx-kpi-grid">
          {[
            { label: 'Returns (30d)',  value: analytics.total_30d || 0,           icon: RotateCcw,      tone: 'purple' as const },
            { label: 'Approval Rate',  value: `${analytics.approval_rate || 0}%`, icon: CheckCircle,    tone: 'green' as const },
            { label: 'Avg Refund',     value: `₹${((analytics.avg_refund_amount || 0)/100).toLocaleString('en-IN')}`, icon: IndianRupee, tone: 'blue' as const, mono: true },
            { label: 'Top Reason',     value: analytics.top_reason || '—',        icon: FileText,       tone: 'lemon' as const },
          ].map(k => (
            <div key={k.label} className="nx-kpi-card">
              <div className="nx-kpi-head">
                <div className="nx-kpi-label">{k.label}</div>
                <div className={`nx-kpi-icon ${k.tone}`}><k.icon size={14} /></div>
              </div>
              <div className={`nx-kpi-value ${k.mono ? 'amount' : ''}`} style={k.mono ? { fontFamily: 'var(--mono)' } : undefined}>{k.value}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="nx-kpi-grid">
          {[0,1,2,3].map(i => <div key={i} className="nx-skeleton" style={{ height: 96, borderRadius: 'var(--radius)' }} />)}
        </div>
      )}
      <div style={{ display: 'flex', gap: '4px', marginBottom: '24px', background: 'var(--bg-secondary)', borderRadius: '10px', padding: '4px', width: 'fit-content' }}>
        {tabs.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 20px', borderRadius: '8px', border: 'none', fontSize: '13px', fontWeight: 600, cursor: 'pointer', background: activeTab === tab.id ? 'var(--purple)' : 'transparent', color: activeTab === tab.id ? '#fff' : 'var(--text-secondary)' }}>
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>
      {activeTab === 'dashboard' && <DashboardTab />}
      {activeTab === 'requests'  && <RequestsTab />}
      {activeTab === 'qc'        && <QcTab />}
      {activeTab === 'refunds'   && <RefundsTab />}
      {activeTab === 'policies'  && <PoliciesTab />}
    </div>
  );
}
