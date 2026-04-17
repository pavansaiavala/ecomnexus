import React, { useState, useEffect, useCallback } from 'react';
import { RotateCcw, CheckCircle, XCircle, AlertTriangle, ClipboardCheck, RefreshCw, DollarSign, Search, PackageOpen, FileText, Loader2 } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

type ReturnsTab = 'dashboard' | 'requests' | 'qc' | 'refunds';

const fmt = (n: any) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const fmtDate = (d: any) => d ? new Date(d).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—';

const cardStyle = { background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)' };
const btnPrimary = { padding: '8px 14px', background: 'var(--orange)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' };
const btnSecondary = { padding: '8px 14px', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' };

const StatusBadge = ({ status }: { status: string }) => {
  const map: Record<string, { bg: string; color: string }> = {
    'Requested': { bg: 'var(--blue)', color: '#fff' },
    'Approved': { bg: 'var(--purple)', color: '#fff' },
    'Received': { bg: 'var(--amber)', color: '#fff' },
    'QC Pending': { bg: 'var(--amber)', color: '#fff' },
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
          { label: 'Refunded (MTD)', value: fmt(stats.refundedValue), icon: DollarSign, color: 'var(--green)' },
          { label: 'Pending Approval', value: stats.pendingApproval, icon: AlertTriangle, color: 'var(--orange)' },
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

      {loading ? <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} /></div> : (
        <div style={{ ...cardStyle, padding: '20px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '16px' }}>Recent Returns</h3>
          {returns.slice(0, 5).map((r: any) => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid var(--cream-2)' }}>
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
      await api.returns.updateReturn(id, { status: 'Approved' });
      success('Return approved');
      load();
    } catch (e: any) {
      toastError(e.message || 'Failed to approve');
    }
  };

  const filtered = statusFilter === 'ALL' ? returns : returns.filter((r: any) => r.status === statusFilter);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '6px' }}>
          {['ALL', 'Requested', 'Approved', 'Received'].map(s => (
            <button key={s} onClick={() => setStatusFilter(s)} style={{
              padding: '6px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 600,
              background: statusFilter === s ? 'var(--orange)' : 'var(--cream-2)',
              color: statusFilter === s ? '#fff' : 'var(--text-secondary)', border: 'none', cursor: 'pointer'
            }}>{s}</button>
          ))}
        </div>
        <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
      </div>

      {loading ? <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} /></div> : (
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream-2)' }}>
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
                <tr key={r.id} style={{ borderBottom: '1px solid var(--cream-2)' }}>
                  <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px', fontWeight: 600 }}>{r.rma_number || r.id.slice(0, 8)}</td>
                  <td style={{ padding: '12px 16px', color: 'var(--text-primary)' }}>{r.customer_name || r.customer?.name || '—'}</td>
                  <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>{r.order_number || '—'}</td>
                  <td style={{ padding: '12px 16px', color: 'var(--text-secondary)', fontSize: '12px' }}>{r.reason || 'N/A'}</td>
                  <td style={{ padding: '12px 16px' }}><StatusBadge status={r.status} /></td>
                  <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                    {r.status === 'Requested' && <button onClick={() => handleApprove(r.id)} style={{ ...btnPrimary, padding: '6px 12px', fontSize: '12px' }}>Approve</button>}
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

// ─── QC Tab ───────────────────────────────────────────────────────────────────
const QcTab = () => {
  const { success, error: toastError } = useToast();
  const [returns, setReturns] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [qcForm, setQcForm] = useState({ condition: 'New', notes: '' });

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

  const handleQCSubmit = async (decision: 'Pass' | 'Fail') => {
    if (!selected) return;
    try {
      await api.returns.submitQC(selected.id, { condition: qcForm.condition, notes: qcForm.notes, decision });
      success(`QC ${decision.toLowerCase()}ed`);
      setSelected(null);
      setQcForm({ condition: 'New', notes: '' });
      load();
    } catch (e: any) {
      toastError(e.message || 'Failed to submit QC');
    }
  };

  const qcQueue = returns.filter((r: any) => ['Received', 'QC Pending'].includes(r.status));

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '16px' }}>
      <div style={{ ...cardStyle, padding: '16px 20px' }}>
        <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '12px' }}>QC Queue ({qcQueue.length})</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {qcQueue.map((r: any) => (
            <div key={r.id} onClick={() => setSelected(r)} style={{
              padding: '12px', borderRadius: '8px', cursor: 'pointer',
              background: selected?.id === r.id ? 'var(--cream-2)' : 'transparent',
              border: `1px solid ${selected?.id === r.id ? 'var(--orange)' : 'var(--cream-2)'}`,
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontFamily: 'var(--mono)', fontSize: '12px', fontWeight: 600 }}>{r.rma_number || r.id.slice(0, 8)}</span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{fmtDate(r.created_at)}</span>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>{r.customer_name || r.customer?.name}</p>
            </div>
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

            <div style={{ marginBottom: '20px' }}>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '8px', display: 'block' }}>Item Condition</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {['New / Resellable', 'Open Box', 'Damaged', 'Wrong Item'].map(c => (
                  <label key={c} style={{
                    padding: '12px', borderRadius: '8px', border: `1px solid ${qcForm.condition === c ? 'var(--orange)' : 'var(--cream-2)'}`,
                    background: qcForm.condition === c ? 'rgba(255,107,53,0.05)' : 'transparent', cursor: 'pointer'
                  }}>
                    <input type="radio" name="condition" checked={qcForm.condition === c} onChange={() => setQcForm({ ...qcForm, condition: c })} style={{ marginRight: '8px' }} />
                    {c}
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

      {loading ? <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} /></div> : (
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream-2)' }}>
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
                <tr key={r.id} style={{ borderBottom: '1px solid var(--cream-2)' }}>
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

// ─── Main component ───────────────────────────────────────────────────────────
export default function Returns() {
  const [activeTab, setActiveTab] = useState<ReturnsTab>('dashboard');

  const tabs: { id: ReturnsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <FileText size={16} /> },
    { id: 'requests', label: 'Requests', icon: <RotateCcw size={16} /> },
    { id: 'qc', label: 'QC Station', icon: <ClipboardCheck size={16} /> },
    { id: 'refunds', label: 'Refunds', icon: <DollarSign size={16} /> },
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
      {activeTab === 'dashboard' && <DashboardTab />}
      {activeTab === 'requests' && <RequestsTab />}
      {activeTab === 'qc' && <QcTab />}
      {activeTab === 'refunds' && <RefundsTab />}
    </div>
  );
}
