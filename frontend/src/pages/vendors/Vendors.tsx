import { useState, useEffect, useCallback } from 'react';
import { Loader2, Plus, Search, Filter, Download, CheckCircle, XCircle, AlertTriangle, Package, FileText, RefreshCw, BarChart2, ThumbsUp, ThumbsDown } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

type VendorTab = 'vendors' | 'purchase_orders' | 'invoices' | 'grns' | 'scorecard';
type KycStatus = 'PENDING_KYC' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
type PoStatus = 'DRAFT' | 'SENT' | 'CONFIRMED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CLOSED' | 'CANCELLED' | 'PENDING_APPROVAL';
type MatchStatus = 'PENDING' | 'PENDING_GRN' | 'MATCHED' | 'DISCREPANCY';

const TABS = [
  { id: 'vendors' as VendorTab, label: 'Vendors', icon: '🏢' },
  { id: 'purchase_orders' as VendorTab, label: 'Purchase Orders', icon: '📋' },
  { id: 'invoices' as VendorTab, label: 'Vendor Invoices', icon: '📄' },
  { id: 'grns' as VendorTab, label: 'GRNs', icon: '📦' },
  { id: 'scorecard' as VendorTab, label: 'Scorecard', icon: '📊' },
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
const kycColors: Record<KycStatus, { bg: string; color: string }> = {
  APPROVED:     { bg: 'rgba(34,197,94,0.1)',   color: 'var(--green)' },
  PENDING_KYC:  { bg: 'rgba(245,158,11,0.1)',  color: 'var(--amber)' },
  UNDER_REVIEW: { bg: 'rgba(59,130,246,0.1)',  color: 'var(--blue)' },
  REJECTED:     { bg: 'rgba(239,68,68,0.1)',   color: 'var(--red)' },
  SUSPENDED:    { bg: 'var(--cream2)',          color: 'var(--text-muted)' },
};

const poStatusColors: Record<PoStatus, { bg: string; color: string }> = {
  DRAFT:               { bg: 'var(--cream2)', color: 'var(--text-muted)' },
  SENT:                { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
  CONFIRMED:           { bg: 'rgba(20,184,166,0.1)', color: 'var(--teal)' },
  PARTIALLY_RECEIVED:  { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' },
  RECEIVED:            { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' },
  CLOSED:              { bg: 'var(--cream2)', color: 'var(--text-muted)' },
  CANCELLED:           { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' },
  PENDING_APPROVAL:    { bg: 'rgba(245,158,11,0.15)', color: 'var(--amber)' },
};

const matchStatusColors: Record<MatchStatus, { bg: string; color: string }> = {
  PENDING:      { bg: 'var(--cream2)', color: 'var(--text-muted)' },
  PENDING_GRN:  { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' },
  MATCHED:      { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' },
  DISCREPANCY:  { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' },
};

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

// ─── Status Badge Component ────────────────────────────────────────────────────
function StatusBadge({ status, type }: { status: string; type: 'kyc' | 'po' | 'match' | 'grn' }) {
  let bg = 'var(--cream2)';
  let color = 'var(--text-muted)';
  
  if (type === 'kyc') {
    const cfg = kycColors[status as keyof typeof kycColors];
    if (cfg) { bg = cfg.bg; color = cfg.color; }
  } else if (type === 'po') {
    const cfg = poStatusColors[status as keyof typeof poStatusColors];
    if (cfg) { bg = cfg.bg; color = cfg.color; }
  } else if (type === 'match') {
    const cfg = matchStatusColors[status as keyof typeof matchStatusColors];
    if (cfg) { bg = cfg.bg; color = cfg.color; }
  } else {
    const grnColors: Record<string, { bg: string; color: string }> = {
      COMPLETED: { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' },
      PENDING: { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' },
    };
    const cfg = grnColors[status];
    if (cfg) { bg = cfg.bg; color = cfg.color; }
  }
  
  return (
    <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: bg, color: color, whiteSpace: 'nowrap' }}>
      {status}
    </span>
  );
}

// ─── KPI Card Component ────────────────────────────────────────────────────────
function KPICard({ label, value, color, subtext }: { label: string; value: string | number; color: string; subtext?: string }) {
  return (
    <div style={{ ...cardStyle, padding: '16px 20px' }}>
      <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{label}</p>
      <p style={{ fontSize: '22px', fontWeight: 700, color }}>{value}</p>
      {subtext && <p style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>{subtext}</p>}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// VENDORS TAB
// ═══════════════════════════════════════════════════════════════════════════════
const VendorsTab = () => {
  const [vendors, setVendors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [kycFilter, setKycFilter] = useState<string>('ALL');
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [suspendTarget, setSuspendTarget] = useState<any | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [vendorForm, setVendorForm] = useState({ name: '', email: '', phone: '', gstin: '', category: '', address: '' });
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.vendors.list({ page_size: 100 })
      .then(d => setVendors((d as any).results || []))
      .catch(() => toastError('Failed to load vendors'))
      .finally(() => setLoading(false));
  }, [toastError]);

  useEffect(() => { load(); }, [load]);

  const filteredVendors = vendors.filter(v => {
    const matchesSearch = !search || v.name?.toLowerCase().includes(search.toLowerCase()) || v.email?.toLowerCase().includes(search.toLowerCase());
    const matchesKyc = kycFilter === 'ALL' || v.kyc_status === kycFilter;
    return matchesSearch && matchesKyc;
  });

  const handleApproveKyc = async (id: string) => {
    if (!confirm("Approve this vendor's KYC?")) return;
    try {
      await api.vendors.approveKyc(id);
      success('KYC approved');
      load();
    } catch { toastError('Could not approve KYC'); }
  };

  const handleRejectKyc = async () => {
    if (!rejectTarget || !rejectReason.trim()) return;
    try {
      await api.vendors.rejectKyc(rejectTarget.id, rejectReason);
      success('KYC rejected');
      setRejectTarget(null);
      setRejectReason('');
      load();
    } catch { toastError('Could not reject KYC'); }
  };

  const handleSuspend = async () => {
    if (!suspendTarget || !suspendReason.trim()) return;
    try {
      await api.vendors.suspendKyc(suspendTarget.id, suspendReason);
      success('Vendor suspended');
      setSuspendTarget(null);
      setSuspendReason('');
      load();
    } catch { toastError('Could not suspend vendor'); }
  };

  const handleAddVendor = async () => {
    if (!vendorForm.name) return;
    setSaving(true);
    try {
      await api.vendors.create(vendorForm);
      success('Vendor added');
      setShowAddModal(false);
      setVendorForm({ name: '', email: '', phone: '', gstin: '', category: '', address: '' });
      load();
    } catch { toastError('Could not add vendor'); }
    finally { setSaving(false); }
  };

  // KPI calculations
  const activeCount = vendors.filter(v => v.kyc_status === 'APPROVED').length;
  const pendingKyc = vendors.filter(v => v.kyc_status === 'PENDING_KYC' || v.kyc_status === 'UNDER_REVIEW').length;
  const rejectedKyc = vendors.filter(v => v.kyc_status === 'REJECTED').length;
  const suspendedCount = vendors.filter(v => v.kyc_status === 'SUSPENDED').length;

  return (
    <>
      {/* KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '14px' }}>
        <KPICard label="Active Vendors" value={activeCount} color="var(--green)" subtext="Approved & trading" />
        <KPICard label="Pending KYC" value={pendingKyc} color="var(--amber)" subtext="Awaiting approval" />
        <KPICard label="Rejected KYC" value={rejectedKyc} color="var(--red)" subtext="Needs review" />
        <KPICard label="Suspended" value={suspendedCount} color="var(--text-muted)" subtext="On hold" />
      </div>

      {/* Filters Row */}
      <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1, maxWidth: '320px' }}>
          <Search size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search vendors..."
            style={{ width: '100%', padding: '9px 12px 9px 34px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', background: 'var(--bg)', boxSizing: 'border-box' }}
          />
        </div>
        <select value={kycFilter} onChange={e => setKycFilter(e.target.value)} style={{ padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', background: 'var(--bg)' }}>
          <option value="ALL">All Status</option>
          <option value="PENDING_KYC">Pending KYC</option>
          <option value="UNDER_REVIEW">Under Review</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
        <button onClick={() => setShowAddModal(true)} style={btnPrimary}>
          <Plus size={14} /> Add Vendor
        </button>
      </div>

      {/* Table */}
      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>{['Vendor', 'KYC Status', 'Category', 'Contact', 'GSTIN', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={6} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>}
            {!loading && filteredVendors.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>No vendors found</td></tr>}
            {!loading && filteredVendors.map(v => {
              const kyc = (v.kyc_status || 'PENDING_KYC') as KycStatus;
              const needsKyc = kyc === 'PENDING_KYC' || kyc === 'UNDER_REVIEW';
              return (
                <tr key={v.id}>
                  <td style={td}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'var(--cream2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '14px', flexShrink: 0 }}>
                        {(v.name || 'V')[0]}
                      </div>
                      <div>
                        <div style={{ fontWeight: 600 }}>{v.name}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{v.email}</div>
                      </div>
                    </div>
                  </td>
                  <td style={td}><StatusBadge status={kyc} type="kyc" /></td>
                  <td style={{ ...td, color: 'var(--text-secondary)' }}>{v.category || '—'}</td>
                  <td style={{ ...td, color: 'var(--text-secondary)', fontSize: '12px' }}>
                    <div>{v.phone || '—'}</div>
                  </td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>{v.gstin || '—'}</td>
                  <td style={td}>
                    {needsKyc ? (
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button onClick={() => handleApproveKyc(v.id)} style={{ padding: '5px 10px', background: 'rgba(34,197,94,0.1)', color: 'var(--green)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <CheckCircle size={12} /> Approve
                        </button>
                        <button onClick={() => { setRejectTarget(v); setRejectReason(''); }} style={{ padding: '5px 10px', background: 'rgba(239,68,68,0.1)', color: 'var(--red)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <XCircle size={12} /> Reject
                        </button>
                      </div>
                    ) : kyc === 'APPROVED' ? (
                      <button onClick={() => { setSuspendTarget(v); setSuspendReason(''); }} style={{ padding: '5px 10px', background: 'var(--cream2)', color: 'var(--text-muted)', border: '1px solid var(--cream3)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>
                        Suspend
                      </button>
                    ) : (
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Reject KYC Modal */}
      {rejectTarget && (
        <Modal title="Reject KYC" onClose={() => setRejectTarget(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
              <div style={{ fontSize: '13px', fontWeight: 600 }}>{rejectTarget.name}</div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{rejectTarget.email}</div>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Rejection Reason *</label>
              <textarea value={rejectReason} onChange={e => setRejectReason(e.target.value)} rows={3} placeholder="Provide detailed reason for KYC rejection..." style={{ ...inp, resize: 'vertical' }} />
            </div>
            <button onClick={handleRejectKyc} disabled={!rejectReason.trim()} style={{ ...btnPrimary, justifyContent: 'center', opacity: rejectReason.trim() ? 1 : 0.5 }}>
              Confirm Rejection
            </button>
          </div>
        </Modal>
      )}

      {/* Suspend Modal */}
      {suspendTarget && (
        <Modal title="Suspend Vendor" onClose={() => setSuspendTarget(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ padding: '12px', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: '8px' }}>
              <div style={{ fontSize: '13px', fontWeight: 600 }}>{suspendTarget.name}</div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>This will prevent the vendor from receiving new POs</div>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Suspension Reason *</label>
              <textarea value={suspendReason} onChange={e => setSuspendReason(e.target.value)} rows={3} placeholder="Reason for suspension..." style={{ ...inp, resize: 'vertical' }} />
            </div>
            <button onClick={handleSuspend} disabled={!suspendReason.trim()} style={{ ...btnPrimary, background: 'var(--amber)', justifyContent: 'center', opacity: suspendReason.trim() ? 1 : 0.5 }}>
              Suspend Vendor
            </button>
          </div>
        </Modal>
      )}

      {/* Add Vendor Modal */}
      {showAddModal && (
        <Modal title="Add New Vendor" onClose={() => setShowAddModal(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Company Name *</label>
              <input type="text" value={vendorForm.name} onChange={e => setVendorForm(f => ({ ...f, name: e.target.value }))} style={inp} placeholder="Acme Suppliers Pvt Ltd" />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Email</label>
                <input type="email" value={vendorForm.email} onChange={e => setVendorForm(f => ({ ...f, email: e.target.value }))} style={inp} placeholder="contact@acme.com" />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Phone</label>
                <input type="text" value={vendorForm.phone} onChange={e => setVendorForm(f => ({ ...f, phone: e.target.value }))} style={inp} placeholder="+91 98765 43210" />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>GSTIN</label>
                <input type="text" value={vendorForm.gstin} onChange={e => setVendorForm(f => ({ ...f, gstin: e.target.value }))} style={inp} placeholder="27AABCU9603R1ZM" />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Category</label>
                <input type="text" value={vendorForm.category} onChange={e => setVendorForm(f => ({ ...f, category: e.target.value }))} style={inp} placeholder="Electronics, Apparel, etc." />
              </div>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Address</label>
              <textarea value={vendorForm.address} onChange={e => setVendorForm(f => ({ ...f, address: e.target.value }))} rows={2} style={{ ...inp, resize: 'none' }} placeholder="Full address..." />
            </div>
            <button onClick={handleAddVendor} disabled={saving || !vendorForm.name} style={{ ...btnPrimary, justifyContent: 'center', opacity: vendorForm.name ? 1 : 0.5 }}>
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Add Vendor
            </button>
          </div>
        </Modal>
      )}
    </>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// PURCHASE ORDERS TAB
// ═══════════════════════════════════════════════════════════════════════════════
const PurchaseOrdersTab = () => {
  const [pos, setPos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [grnTarget, setGrnTarget] = useState<any | null>(null);
  const [grnItems, setGrnItems] = useState<any[]>([]);
  const [grnNotes, setGrnNotes] = useState('');
  const [grnLoading, setGrnLoading] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [vendors, setVendors] = useState<any[]>([]);
  const [poForm, setPoForm] = useState({ vendor_id: '', expected_by: '', notes: '' });
  const [poLineItems, setPoLineItems] = useState([{ sku: '', product_name: '', quantity: '', unit_price: '' }]);
  const [creating, setCreating] = useState(false);
  // PO approval workflow
  const [rejectPoTarget, setRejectPoTarget] = useState<any | null>(null);
  const [rejectPoReason, setRejectPoReason] = useState('');
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.vendors.getPurchaseOrders({ page_size: 50 })
      .then(d => setPos((d as any).results || []))
      .catch(() => toastError('Failed to load purchase orders'))
      .finally(() => setLoading(false));
  }, [toastError]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (showCreateModal) {
      api.vendors.list({ page_size: 100, kyc_status: 'APPROVED' })
        .then(d => setVendors((d as any).results || []))
        .catch(() => {});
    }
  }, [showCreateModal]);

  const filteredPOs = statusFilter === 'ALL' ? pos : pos.filter(p => p.status === statusFilter);

  const openGrn = (po: any) => {
    setGrnTarget(po);
    setGrnItems((po.line_items || []).map((item: any) => ({
      ...item,
      received_qty: 0,
      rejected_qty: 0,
      qc_status: 'PASS',
    })));
    setGrnNotes('');
  };

  const handleGrn = async () => {
    if (!grnTarget) return;
    setGrnLoading(true);
    try {
      await api.vendors.createGrn(grnTarget.id, {
        items: grnItems.map(i => ({ sku: i.sku, received_qty: Number(i.received_qty), rejected_qty: Number(i.rejected_qty), qc_status: i.qc_status })),
        notes: grnNotes,
      });
      success('GRN recorded successfully');
      setGrnTarget(null);
      load();
    } catch { toastError('GRN creation failed'); }
    finally { setGrnLoading(false); }
  };

  const handleCreatePO = async () => {
    if (!poForm.vendor_id || poLineItems.length === 0) return;
    setCreating(true);
    try {
      await api.vendors.createPurchaseOrder?.({
        vendor_id: poForm.vendor_id,
        expected_by: poForm.expected_by,
        notes: poForm.notes,
        line_items: poLineItems.filter(i => i.sku && i.quantity).map(i => ({
          sku: i.sku,
          product_name: i.product_name,
          quantity: Number(i.quantity),
          unit_price: Number(i.unit_price) * 100, // Convert to paise
        })),
      });
      success('Purchase Order created');
      setShowCreateModal(false);
      setPoForm({ vendor_id: '', expected_by: '', notes: '' });
      setPoLineItems([{ sku: '', product_name: '', quantity: '', unit_price: '' }]);
      load();
    } catch { toastError('Failed to create PO'); }
    finally { setCreating(false); }
  };

  const handleApprovePO = async (id: string) => {
    setApprovingId(id);
    try {
      await api.vendors.approvePO(id);
      success('Purchase order approved');
      load();
    } catch { toastError('Could not approve PO'); }
    finally { setApprovingId(null); }
  };

  const handleRejectPO = async () => {
    if (!rejectPoTarget || !rejectPoReason.trim()) return;
    try {
      await (api.vendors as any).rejectPO(rejectPoTarget.id, { reason: rejectPoReason });
      success('Purchase order rejected');
      setRejectPoTarget(null);
      setRejectPoReason('');
      load();
    } catch { toastError('Could not reject PO'); }
  };

  const handleCancelPO = (po: any) => {
    setConfirmState({
      title: 'Cancel Purchase Order',
      message: `Cancel PO ${po.po_number}? This cannot be undone.`,
      onConfirm: async () => {
        setConfirmState(null);
        setCancellingId(po.id);
        try {
          await api.vendors.cancelPO(po.id, 'Cancelled by user');
          success('Purchase order cancelled');
          load();
        } catch { toastError('Could not cancel PO'); }
        finally { setCancellingId(null); }
      },
    });
  };

  const addPoLine = () => setPoLineItems(prev => [...prev, { sku: '', product_name: '', quantity: '', unit_price: '' }]);
  const removePoLine = (i: number) => setPoLineItems(prev => prev.filter((_, idx) => idx !== i));
  const updatePoLine = (i: number, field: string, val: string) =>
    setPoLineItems(prev => prev.map((l, idx) => idx === i ? { ...l, [field]: val } : l));

  const poTotal = poLineItems.reduce((s, l) => s + (Number(l.quantity || 0) * Number(l.unit_price || 0)), 0);

  // KPI calculations
  const draftCount = pos.filter(p => p.status === 'DRAFT').length;
  const sentCount = pos.filter(p => p.status === 'SENT' || p.status === 'CONFIRMED').length;
  const receivingCount = pos.filter(p => p.status === 'PARTIALLY_RECEIVED').length;
  const closedCount = pos.filter(p => p.status === 'RECEIVED' || p.status === 'CLOSED').length;

  return (
    <>
      {/* KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '14px' }}>
        <KPICard label="Total POs" value={pos.length} color="var(--blue)" />
        <KPICard label="Draft" value={draftCount} color="var(--text-muted)" />
        <KPICard label="Sent/Confirmed" value={sentCount} color="var(--teal)" />
        <KPICard label="Receiving" value={receivingCount} color="var(--amber)" />
        <KPICard label="Closed" value={closedCount} color="var(--green)" />
      </div>

      {/* Filter Row */}
      <div style={{ display: 'flex', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          {['ALL', 'DRAFT', 'SENT', 'CONFIRMED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED'].map(status => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              style={{
                padding: '6px 12px', borderRadius: '6px', border: 'none', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
                background: statusFilter === status ? 'var(--purple)' : 'var(--cream2)',
                color: statusFilter === status ? '#fff' : 'var(--text-secondary)',
              }}
            >
              {status === 'ALL' ? 'All' : status.replace(/_/g, ' ')}
            </button>
          ))}
        </div>
        <button onClick={() => setShowCreateModal(true)} style={btnPrimary}>
          <Plus size={14} /> Create PO
        </button>
      </div>

      {/* Table */}
      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>{['PO #', 'Vendor', 'Items', 'Total Amount', 'Status', 'Expected By', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>}
            {!loading && filteredPOs.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>No purchase orders found</td></tr>}
            {!loading && filteredPOs.map(po => {
              const canGrn = ['CONFIRMED', 'PARTIALLY_RECEIVED'].includes(po.status);
              const canCancel = ['DRAFT', 'SENT'].includes(po.status);
              const isPendingApproval = po.status === 'PENDING_APPROVAL';
              return (
                <tr key={po.id}>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--blue)' }}>{po.po_number}</td>
                  <td style={{ ...td, fontWeight: 600 }}>{po.vendor_name || po.vendor?.name}</td>
                  <td style={{ ...td, textAlign: 'center' }}>{po.line_items?.length ?? po.items_count ?? 0}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono)' }}>{fmt(po.total_amount / 100)}</td>
                  <td style={td}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                      <StatusBadge status={po.status} type="po" />
                      {isPendingApproval && (
                        <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: 'rgba(245,158,11,0.15)', color: 'var(--amber)', whiteSpace: 'nowrap' }}>
                          Pending Approval
                        </span>
                      )}
                    </div>
                  </td>
                  <td style={{ ...td, fontSize: '12px', color: 'var(--text-muted)' }}>{fmtDate(po.expected_by || po.expected_delivery)}</td>
                  <td style={td}>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {isPendingApproval && (
                        <>
                          <button
                            onClick={() => handleApprovePO(po.id)}
                            disabled={approvingId === po.id}
                            style={{ padding: '5px 10px', background: 'rgba(34,197,94,0.1)', color: 'var(--green)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', opacity: approvingId === po.id ? 0.6 : 1 }}
                          >
                            {approvingId === po.id ? <Loader2 size={11} className="animate-spin" /> : <ThumbsUp size={11} />} Approve
                          </button>
                          <button
                            onClick={() => { setRejectPoTarget(po); setRejectPoReason(''); }}
                            style={{ padding: '5px 10px', background: 'rgba(239,68,68,0.1)', color: 'var(--red)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                          >
                            <ThumbsDown size={11} /> Reject
                          </button>
                        </>
                      )}
                      {canGrn && (
                        <button onClick={() => openGrn(po)} style={{ padding: '5px 10px', background: 'rgba(200,64,10,0.1)', color: 'var(--purple)', border: '1px solid rgba(200,64,10,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <Package size={12} /> GRN
                        </button>
                      )}
                      {canCancel && (
                        <button
                          onClick={() => handleCancelPO(po)}
                          disabled={cancellingId === po.id}
                          style={{ padding: '5px 10px', background: 'var(--cream2)', color: 'var(--text-muted)', border: '1px solid var(--cream3)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', opacity: cancellingId === po.id ? 0.6 : 1 }}
                        >
                          {cancellingId === po.id ? <Loader2 size={11} className="animate-spin" /> : 'Cancel'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Reject PO Modal */}
      {rejectPoTarget && (
        <Modal title={`Reject PO — ${rejectPoTarget.po_number}`} onClose={() => setRejectPoTarget(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ padding: '12px', background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.15)', borderRadius: '8px' }}>
              <div style={{ fontSize: '13px', fontWeight: 600 }}>{rejectPoTarget.vendor_name || rejectPoTarget.vendor?.name}</div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>PO Total: {fmt(rejectPoTarget.total_amount / 100)}</div>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Rejection Reason *</label>
              <textarea
                value={rejectPoReason}
                onChange={e => setRejectPoReason(e.target.value)}
                rows={3}
                placeholder="Provide reason for rejecting this purchase order..."
                style={{ ...inp, resize: 'vertical' }}
              />
            </div>
            <button
              onClick={handleRejectPO}
              disabled={!rejectPoReason.trim()}
              style={{ ...btnPrimary, justifyContent: 'center', background: 'var(--red)', opacity: rejectPoReason.trim() ? 1 : 0.5 }}
            >
              <XCircle size={14} /> Confirm Rejection
            </button>
          </div>
        </Modal>
      )}

      {/* GRN Modal */}
      {grnTarget && (
        <Modal title={`Record GRN — ${grnTarget.po_number}`} onClose={() => setGrnTarget(null)} wide>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Vendor</div>
                <div style={{ fontSize: '14px', fontWeight: 600 }}>{grnTarget.vendor_name || grnTarget.vendor?.name}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Expected</div>
                <div style={{ fontSize: '14px', fontWeight: 600 }}>{fmtDate(grnTarget.expected_by)}</div>
              </div>
            </div>

            {grnItems.length > 0 ? (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: 'var(--cream2)' }}>
                    {['Product', 'SKU', 'Ordered', 'Received', 'Rejected', 'QC'].map(h => (
                      <th key={h} style={{ padding: '10px 8px', textAlign: 'left', fontWeight: 600, color: 'var(--text-muted)', fontSize: '10px', textTransform: 'uppercase' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {grnItems.map((item, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                      <td style={{ padding: '10px 8px' }}>
                        <div style={{ fontWeight: 500 }}>{item.product_name}</div>
                      </td>
                      <td style={{ padding: '10px 8px', fontFamily: 'var(--mono)', fontSize: '11px' }}>{item.sku}</td>
                      <td style={{ padding: '10px 8px', textAlign: 'center', fontWeight: 600 }}>{item.ordered_qty || item.quantity}</td>
                      <td style={{ padding: '10px 8px' }}>
                        <input type="number" min="0" value={item.received_qty} onChange={e => setGrnItems(prev => prev.map((it, i) => i === idx ? { ...it, received_qty: Number(e.target.value) } : it))} style={{ width: '70px', padding: '5px 8px', borderRadius: '6px', border: '1px solid var(--card-border)', fontSize: '12px', textAlign: 'center' }} />
                      </td>
                      <td style={{ padding: '10px 8px' }}>
                        <input type="number" min="0" value={item.rejected_qty} onChange={e => setGrnItems(prev => prev.map((it, i) => i === idx ? { ...it, rejected_qty: Number(e.target.value) } : it))} style={{ width: '70px', padding: '5px 8px', borderRadius: '6px', border: '1px solid var(--card-border)', fontSize: '12px', textAlign: 'center' }} />
                      </td>
                      <td style={{ padding: '10px 8px' }}>
                        <select value={item.qc_status} onChange={e => setGrnItems(prev => prev.map((it, i) => i === idx ? { ...it, qc_status: e.target.value } : it))} style={{ padding: '5px 8px', borderRadius: '6px', border: '1px solid var(--card-border)', fontSize: '11px' }}>
                          <option value="PASS">PASS</option>
                          <option value="FAIL">FAIL</option>
                          <option value="PENDING">PENDING</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', textAlign: 'center', padding: '16px' }}>No line items found for this PO</p>
            )}

            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Notes</label>
              <textarea value={grnNotes} onChange={e => setGrnNotes(e.target.value)} rows={2} placeholder="Inspection notes, discrepancies, etc..." style={{ ...inp, resize: 'none' }} />
            </div>

            <button onClick={handleGrn} disabled={grnLoading} style={{ ...btnPrimary, justifyContent: 'center' }}>
              {grnLoading ? <Loader2 size={14} className="animate-spin" /> : <Package size={14} />} Record GRN
            </button>
          </div>
        </Modal>
      )}

      {confirmState && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', zIndex: 1000 }}>
          <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: '16px', width: '100%', maxWidth: '360px', textAlign: 'center', padding: '24px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '8px' }}>{confirmState.title}</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px' }}>{confirmState.message}</p>
            <div style={{ display: 'flex', gap: '12px' }}>
              <button onClick={() => setConfirmState(null)} style={{ flex: 1, padding: '9px 16px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg)', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>Cancel</button>
              <button onClick={confirmState.onConfirm} style={{ flex: 1, padding: '9px 16px', borderRadius: '8px', border: 'none', background: 'var(--red)', color: '#fff', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>Confirm</button>
            </div>
          </div>
        </div>
      )}

      {/* Create PO Modal */}
      {showCreateModal && (
        <Modal title="Create Purchase Order" onClose={() => setShowCreateModal(false)} wide>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Vendor *</label>
                <select value={poForm.vendor_id} onChange={e => setPoForm(f => ({ ...f, vendor_id: e.target.value }))} style={inp}>
                  <option value="">Select vendor...</option>
                  {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Expected By</label>
                <input type="date" value={poForm.expected_by} onChange={e => setPoForm(f => ({ ...f, expected_by: e.target.value }))} style={inp} />
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <label style={{ fontSize: '12px', fontWeight: 600 }}>Line Items</label>
                <button onClick={addPoLine} style={{ padding: '4px 10px', background: 'var(--cream2)', border: '1px solid var(--card-border)', borderRadius: '6px', fontSize: '11px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Plus size={11} /> Add Item
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {poLineItems.map((l, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 100px 80px 100px auto', gap: '8px', alignItems: 'center' }}>
                    <input type="text" placeholder="Product name" value={l.product_name} onChange={e => updatePoLine(i, 'product_name', e.target.value)} style={{ ...inp }} />
                    <input type="text" placeholder="SKU" value={l.sku} onChange={e => updatePoLine(i, 'sku', e.target.value)} style={{ ...inp }} />
                    <input type="number" placeholder="Qty" value={l.quantity} onChange={e => updatePoLine(i, 'quantity', e.target.value)} style={{ ...inp }} />
                    <input type="number" placeholder="Unit ₹" value={l.unit_price} onChange={e => updatePoLine(i, 'unit_price', e.target.value)} style={{ ...inp }} />
                    {poLineItems.length > 1 ? (
                      <button onClick={() => removePoLine(i)} style={{ padding: '6px 8px', background: 'none', border: '1px solid var(--cream3)', borderRadius: '6px', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '14px' }}>×</button>
                    ) : <div />}
                  </div>
                ))}
              </div>
              <div style={{ textAlign: 'right', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '10px' }}>
                PO Total: <span style={{ fontFamily: 'var(--mono)', color: 'var(--purple)' }}>{fmt(poTotal)}</span>
              </div>
            </div>

            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Notes</label>
              <textarea value={poForm.notes} onChange={e => setPoForm(f => ({ ...f, notes: e.target.value }))} rows={2} style={{ ...inp, resize: 'none' }} placeholder="Special instructions, delivery requirements..." />
            </div>

            <button onClick={handleCreatePO} disabled={creating || !poForm.vendor_id} style={{ ...btnPrimary, justifyContent: 'center', opacity: poForm.vendor_id ? 1 : 0.5 }}>
              {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Create Purchase Order
            </button>
          </div>
        </Modal>
      )}
    </>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// VENDOR INVOICES TAB (3-Way Matching)
// ═══════════════════════════════════════════════════════════════════════════════
const VendorInvoicesTab = () => {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [matchResults, setMatchResults] = useState<Record<string, { status: MatchStatus; message: string; details?: any }>>({});
  const [selectedInvoice, setSelectedInvoice] = useState<any | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const { error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.vendors.getVendorInvoices({ page_size: 50 })
      .then(d => setInvoices((d as any).results || []))
      .catch(() => toastError('Failed to load invoices'))
      .finally(() => setLoading(false));
  }, [toastError]);

  useEffect(() => { load(); }, [load]);

  const handleMatch = async (id: string) => {
    try {
      const result: any = await api.vendors.runInvoiceMatch(id);
      const status = (result.match_status || result.status || 'MATCHED') as MatchStatus;
      setMatchResults(prev => ({
        ...prev,
        [id]: {
          status,
          message: status === 'MATCHED' ? '✓ 3-Way Match Confirmed' : `⚠ Discrepancy detected`,
          details: result,
        }
      }));
    } catch { toastError('Invoice match failed'); }
  };

  const filteredInvoices = statusFilter === 'ALL' ? invoices : invoices.filter(i => (i.match_status || 'PENDING') === statusFilter);

  // KPI calculations
  const pendingCount = invoices.filter(i => (i.match_status || 'PENDING') === 'PENDING').length;
  const matchedCount = invoices.filter(i => i.match_status === 'MATCHED').length;
  const discrepancyCount = invoices.filter(i => i.match_status === 'DISCREPANCY').length;
  const totalAmount = invoices.reduce((a, i) => a + (i.amount || i.total_amount || 0), 0);

  return (
    <>
      {/* KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '14px' }}>
        <KPICard label="Pending Match" value={pendingCount} color="var(--amber)" subtext="Awaiting verification" />
        <KPICard label="Matched" value={matchedCount} color="var(--green)" subtext="3-way verified" />
        <KPICard label="Discrepancies" value={discrepancyCount} color="var(--red)" subtext="Requires attention" />
        <KPICard label="Total Value" value={fmt(totalAmount / 100)} color="var(--blue)" subtext="All invoices" />
      </div>

      {/* Filter Row */}
      <div style={{ display: 'flex', gap: '8px' }}>
        {['ALL', 'PENDING', 'PENDING_GRN', 'MATCHED', 'DISCREPANCY'].map(status => (
          <button
            key={status}
            onClick={() => setStatusFilter(status)}
            style={{
              padding: '6px 12px', borderRadius: '6px', border: 'none', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
              background: statusFilter === status ? 'var(--purple)' : 'var(--cream2)',
              color: statusFilter === status ? '#fff' : 'var(--text-secondary)',
            }}
          >
            {status === 'ALL' ? 'All' : status.replace(/_/g, ' ')}
          </button>
        ))}
      </div>

      {/* 3-Way Match Legend */}
      <div style={{ padding: '12px 16px', background: 'rgba(59,130,246,0.05)', border: '1px solid rgba(59,130,246,0.15)', borderRadius: '8px', fontSize: '12px' }}>
        <strong>3-Way Match:</strong> PO (Purchase Order) ↔ GRN (Goods Receipt) ↔ Invoice. All three must align for auto-approval.
      </div>

      {/* Table */}
      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>{['Invoice #', 'Vendor', 'PO #', 'Amount', 'Match Status', 'Discrepancy', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>}
            {!loading && filteredInvoices.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>No vendor invoices found</td></tr>}
            {!loading && filteredInvoices.map(inv => {
              const ms = (inv.match_status || 'PENDING') as MatchStatus;
              const inline = matchResults[inv.id];
              const hasDiscrepancy = inline?.status === 'DISCREPANCY' || ms === 'DISCREPANCY';
              return (
                <tr key={inv.id}>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--blue)' }}>{inv.invoice_number}</td>
                  <td style={{ ...td, fontWeight: 600 }}>{inv.vendor_name || inv.vendor?.name}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', color: 'var(--text-secondary)' }}>{inv.po_number || '—'}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono)' }}>{fmt((inv.amount || inv.total_amount || 0) / 100)}</td>
                  <td style={td}>
                    {inline ? (
                      <StatusBadge status={inline.status} type="match" />
                    ) : (
                      <StatusBadge status={ms} type="match" />
                    )}
                  </td>
                  <td style={td}>
                    {hasDiscrepancy && (
                      <span style={{ fontSize: '11px', color: 'var(--red)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <AlertTriangle size={12} /> Amount mismatch
                      </span>
                    )}
                  </td>
                  <td style={td}>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      {(ms === 'PENDING' || ms === 'PENDING_GRN') && !inline && (
                        <button onClick={() => handleMatch(inv.id)} style={{ padding: '5px 10px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)', border: '1px solid rgba(59,130,246,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <RefreshCw size={12} /> Run Match
                        </button>
                      )}
                      <button onClick={() => setSelectedInvoice(inv)} style={{ padding: '5px 10px', background: 'var(--cream2)', color: 'var(--text-secondary)', border: '1px solid var(--cream3)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>
                        Details
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Invoice Detail Modal */}
      {selectedInvoice && (
        <Modal title={`Invoice ${selectedInvoice.invoice_number}`} onClose={() => setSelectedInvoice(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Vendor</div>
                <div style={{ fontSize: '14px', fontWeight: 600 }}>{selectedInvoice.vendor_name || selectedInvoice.vendor?.name}</div>
              </div>
              <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Amount</div>
                <div style={{ fontSize: '14px', fontWeight: 600, fontFamily: 'var(--mono)' }}>{fmt((selectedInvoice.amount || selectedInvoice.total_amount || 0) / 100)}</div>
              </div>
            </div>

            <div>
              <h4 style={{ fontSize: '12px', fontWeight: 700, marginBottom: '8px', textTransform: 'uppercase', color: 'var(--text-muted)' }}>3-Way Match Status</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px', background: 'rgba(34,197,94,0.05)', borderRadius: '6px' }}>
                  <CheckCircle size={16} color="var(--green)" />
                  <span style={{ fontSize: '13px' }}>Purchase Order: {selectedInvoice.po_number || 'Linked'}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px', background: selectedInvoice.grn_id ? 'rgba(34,197,94,0.05)' : 'rgba(245,158,11,0.05)', borderRadius: '6px' }}>
                  {selectedInvoice.grn_id ? <CheckCircle size={16} color="var(--green)" /> : <AlertTriangle size={16} color="var(--amber)" />}
                  <span style={{ fontSize: '13px' }}>GRN: {selectedInvoice.grn_id ? 'Received' : 'Pending'}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px', background: 'rgba(34,197,94,0.05)', borderRadius: '6px' }}>
                  <CheckCircle size={16} color="var(--green)" />
                  <span style={{ fontSize: '13px' }}>Invoice: {selectedInvoice.invoice_number}</span>
                </div>
              </div>
            </div>

            {selectedInvoice.notes && (
              <div>
                <h4 style={{ fontSize: '12px', fontWeight: 700, marginBottom: '8px', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Notes</h4>
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{selectedInvoice.notes}</p>
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// GRNS TAB
// ═══════════════════════════════════════════════════════════════════════════════
const GRNsTab = () => {
  const [grns, setGrns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedGrn, setSelectedGrn] = useState<any | null>(null);
  const { error: toastError } = useToast();

  useEffect(() => {
    api.vendors.getGrns({ page_size: 50 })
      .then(d => setGrns((d as any).results || []))
      .catch(() => toastError('Failed to load GRNs'))
      .finally(() => setLoading(false));
  }, [toastError]);

  // KPI calculations
  const completedCount = grns.filter(g => g.status === 'COMPLETED').length;
  const pendingCount = grns.filter(g => g.status !== 'COMPLETED').length;
  const totalItems = grns.reduce((a, g) => a + (g.total_items || g.items?.length || 0), 0);

  return (
    <>
      {/* KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '14px' }}>
        <KPICard label="Total GRNs" value={grns.length} color="var(--blue)" />
        <KPICard label="Completed" value={completedCount} color="var(--green)" />
        <KPICard label="Pending" value={pendingCount} color="var(--amber)" />
        <KPICard label="Items Processed" value={totalItems} color="var(--purple)" />
      </div>

      {/* Table */}
      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>{['GRN #', 'PO #', 'Vendor', 'Total Items', 'Date', 'Status', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>}
            {!loading && grns.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>No GRNs recorded</td></tr>}
            {!loading && grns.map(g => (
              <tr key={g.id}>
                <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--blue)' }}>{g.grn_number}</td>
                <td style={{ ...td, fontFamily: 'var(--mono)', color: 'var(--text-secondary)' }}>{g.po_number || '—'}</td>
                <td style={{ ...td, fontWeight: 600 }}>{g.vendor_name || g.vendor?.name}</td>
                <td style={{ ...td, textAlign: 'center' }}>{g.total_items || g.items?.length || 0}</td>
                <td style={{ ...td, fontSize: '12px', color: 'var(--text-muted)' }}>{fmtDate(g.created_at)}</td>
                <td style={td}>
                  <StatusBadge status={g.status || 'PENDING'} type="grn" />
                </td>
                <td style={td}>
                  <button onClick={() => setSelectedGrn(g)} style={{ padding: '5px 10px', background: 'var(--cream2)', color: 'var(--text-secondary)', border: '1px solid var(--cream3)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>
                    View
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* GRN Detail Modal */}
      {selectedGrn && (
        <Modal title={`GRN ${selectedGrn.grn_number}`} onClose={() => setSelectedGrn(null)} wide>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
              <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>PO Reference</div>
                <div style={{ fontSize: '14px', fontWeight: 600, fontFamily: 'var(--mono)' }}>{selectedGrn.po_number || '—'}</div>
              </div>
              <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Vendor</div>
                <div style={{ fontSize: '14px', fontWeight: 600 }}>{selectedGrn.vendor_name || selectedGrn.vendor?.name}</div>
              </div>
              <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Date</div>
                <div style={{ fontSize: '14px', fontWeight: 600 }}>{fmtDate(selectedGrn.created_at)}</div>
              </div>
            </div>

            <div>
              <h4 style={{ fontSize: '12px', fontWeight: 700, marginBottom: '12px', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Received Items</h4>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: 'var(--cream2)' }}>
                    {['SKU', 'Product', 'Ordered', 'Received', 'Rejected', 'QC Status'].map(h => (
                      <th key={h} style={{ padding: '10px 8px', textAlign: 'left', fontWeight: 600, color: 'var(--text-muted)', fontSize: '10px', textTransform: 'uppercase' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(selectedGrn.items || []).map((item: any, idx: number) => (
                    <tr key={idx} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                      <td style={{ padding: '10px 8px', fontFamily: 'var(--mono)', fontSize: '11px' }}>{item.sku}</td>
                      <td style={{ padding: '10px 8px' }}>{item.product_name}</td>
                      <td style={{ padding: '10px 8px', textAlign: 'center' }}>{item.ordered_qty}</td>
                      <td style={{ padding: '10px 8px', textAlign: 'center', fontWeight: 600, color: 'var(--green)' }}>{item.received_qty}</td>
                      <td style={{ padding: '10px 8px', textAlign: 'center', color: item.rejected_qty > 0 ? 'var(--red)' : 'var(--text-muted)' }}>{item.rejected_qty}</td>
                      <td style={{ padding: '10px 8px' }}>
                        <StatusBadge status={item.qc_status} type="grn" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedGrn.notes && (
              <div style={{ padding: '12px', background: 'rgba(59,130,246,0.05)', borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>Notes</div>
                <div style={{ fontSize: '13px' }}>{selectedGrn.notes}</div>
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// SCORECARD TAB
// ═══════════════════════════════════════════════════════════════════════════════
const ScorecardTab = () => {
  const [vendors, setVendors] = useState<any[]>([]);
  const [selectedVendorId, setSelectedVendorId] = useState<string>('');
  const [scorecard, setScorecard] = useState<any | null>(null);
  const [loadingVendors, setLoadingVendors] = useState(true);
  const [loadingScorecard, setLoadingScorecard] = useState(false);
  const { error: toastError } = useToast();

  useEffect(() => {
    api.vendors.list({ page_size: 100 })
      .then(d => setVendors((d as any).results || []))
      .catch(() => toastError('Failed to load vendors'))
      .finally(() => setLoadingVendors(false));
  }, [toastError]);

  useEffect(() => {
    if (!selectedVendorId) { setScorecard(null); return; }
    setLoadingScorecard(true);
    (api.vendors as any).getScorecard(selectedVendorId)
      .then((d: any) => setScorecard(d))
      .catch(() => toastError('Failed to load scorecard'))
      .finally(() => setLoadingScorecard(false));
  }, [selectedVendorId, toastError]);

  const kpis = scorecard ? [
    { label: 'On-Time Delivery', value: `${scorecard.on_time_delivery_pct ?? scorecard.on_time_pct ?? '—'}%`, color: 'var(--green)', pct: scorecard.on_time_delivery_pct ?? scorecard.on_time_pct ?? 0 },
    { label: 'Quality Rejection', value: `${scorecard.quality_rejection_pct ?? scorecard.rejection_pct ?? '—'}%`, color: 'var(--red)', pct: scorecard.quality_rejection_pct ?? scorecard.rejection_pct ?? 0 },
    { label: 'Avg Lead Time', value: `${scorecard.avg_lead_time_days ?? '—'} days`, color: 'var(--blue)', pct: null },
    { label: 'Total POs', value: scorecard.total_pos ?? scorecard.po_count ?? '—', color: 'var(--purple)', pct: null },
    { label: 'Outstanding Amount', value: scorecard.outstanding_amount_paise != null ? fmt(scorecard.outstanding_amount_paise / 100) : (scorecard.outstanding_amount != null ? fmt(scorecard.outstanding_amount / 100) : '—'), color: 'var(--amber)', pct: null },
  ] : [];

  const monthlyTrend: any[] = scorecard?.monthly_trend ?? [];

  return (
    <>
      {/* Vendor Selector */}
      <div style={{ ...cardStyle, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '16px' }}>
        <BarChart2 size={18} style={{ color: 'var(--purple)', flexShrink: 0 }} />
        <div style={{ flex: 1, maxWidth: '360px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Select Vendor</label>
          {loadingVendors ? (
            <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Loading vendors...</div>
          ) : (
            <select
              value={selectedVendorId}
              onChange={e => setSelectedVendorId(e.target.value)}
              style={{ ...inp, maxWidth: '360px' }}
            >
              <option value="">Choose a vendor to view scorecard...</option>
              {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          )}
        </div>
      </div>

      {!selectedVendorId && (
        <div style={{ ...cardStyle, padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
          <BarChart2 size={32} style={{ margin: '0 auto 12px', opacity: 0.3 }} />
          <div style={{ fontSize: '14px' }}>Select a vendor above to view their performance scorecard</div>
        </div>
      )}

      {selectedVendorId && loadingScorecard && (
        <div style={{ textAlign: 'center', padding: '48px' }}>
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
        </div>
      )}

      {selectedVendorId && !loadingScorecard && scorecard && (
        <>
          {/* KPI Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '14px' }}>
            {kpis.map(k => (
              <KPICard key={k.label} label={k.label} value={k.value} color={k.color} />
            ))}
          </div>

          {/* Bar Chart — On-Time Delivery % and Rejection % */}
          {kpis.slice(0, 2).map(k => k.pct !== null && (
            <div key={k.label} style={{ ...cardStyle, padding: '16px 20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '13px', fontWeight: 600 }}>{k.label}</span>
                <span style={{ fontSize: '13px', fontWeight: 700, color: k.color }}>{k.value}</span>
              </div>
              <div style={{ height: '10px', background: 'var(--cream2)', borderRadius: '5px', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${Math.min(100, Number(k.pct) || 0)}%`, background: k.color, borderRadius: '5px', transition: 'width 0.4s ease' }} />
              </div>
            </div>
          ))}

          {/* Monthly Trend */}
          <div style={{ ...cardStyle, padding: '20px' }}>
            <h3 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '16px', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Last 6 Months — Delivery Trend</h3>
            {monthlyTrend.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)', fontSize: '13px' }}>Trend data not available</div>
            ) : (
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', height: '120px' }}>
                {monthlyTrend.slice(-6).map((m: any, i: number) => {
                  const pct = m.on_time_pct ?? m.on_time_delivery_pct ?? 0;
                  return (
                    <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                      <div style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-secondary)' }}>{pct}%</div>
                      <div style={{ width: '100%', background: 'var(--cream2)', borderRadius: '4px 4px 0 0', position: 'relative', height: '80px', display: 'flex', alignItems: 'flex-end' }}>
                        <div style={{
                          width: '100%',
                          height: `${Math.min(100, Number(pct) || 0)}%`,
                          background: Number(pct) >= 80 ? 'var(--green)' : Number(pct) >= 60 ? 'var(--amber)' : 'var(--red)',
                          borderRadius: '4px 4px 0 0',
                          minHeight: '4px',
                          transition: 'height 0.4s ease',
                        }} />
                      </div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)', textAlign: 'center' }}>{m.month || m.period || `M${i + 1}`}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {selectedVendorId && !loadingScorecard && !scorecard && (
        <div style={{ ...cardStyle, padding: '48px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
          No scorecard data available for this vendor yet.
        </div>
      )}
    </>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════════════════════
export default function Vendors() {
  const [activeTab, setActiveTab] = useState<VendorTab>('vendors');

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
            <span>{tab.icon}</span> {tab.label}
          </button>
        ))}
      </div>
      {activeTab === 'vendors' && <VendorsTab />}
      {activeTab === 'purchase_orders' && <PurchaseOrdersTab />}
      {activeTab === 'invoices' && <VendorInvoicesTab />}
      {activeTab === 'grns' && <GRNsTab />}
      {activeTab === 'scorecard' && <ScorecardTab />}
    </div>
  );
}
