import { useState, useEffect, useCallback, useRef } from 'react';
import {
  RefreshCw, ShieldCheck, AlertTriangle, CheckCircle, Clock,
  Plus, FileText, X, ChevronDown, Bell,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

// ─── Types ───────────────────────────────────────────────────────

interface WarrantyRecord {
  id: string;
  claim_number?: string;
  product_name?: string;
  product_id?: string;
  customer_name?: string;
  customer_id?: string;
  serial_number?: string;
  purchase_date?: string;
  warranty_expires_at?: string;
  warranty_period_months?: number;
  coverage_notes?: string;
  status?: 'REGISTERED' | 'CLAIM_SUBMITTED' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED' | 'RESOLVED' | 'EXPIRED';
  created_at?: string;
}

interface WarrantyClaim {
  id: string;
  warranty_record_id?: string;
  issue?: string;
  issue_type?: string;
  preferred_resolution?: string;
  status?: string;
  resolution_notes?: string;
  created_at?: string;
}

interface ExpiryBatch {
  id: string;
  expiry_window?: string;
  count?: number;
  date_from?: string;
  date_to?: string;
  notified?: boolean;
}

// ─── Constants ───────────────────────────────────────────────────

const STATUS_TONE: Record<string, { label: string; tone: string }> = {
  REGISTERED:      { label: 'Registered',      tone: 'blue' },
  CLAIM_SUBMITTED: { label: 'Claim Submitted', tone: 'lemon' },
  IN_REVIEW:       { label: 'In Review',       tone: 'lemon' },
  APPROVED:        { label: 'Approved',        tone: 'green' },
  REJECTED:        { label: 'Rejected',        tone: 'red' },
  RESOLVED:        { label: 'Resolved',        tone: 'green' },
  EXPIRED:         { label: 'Expired',         tone: 'red' },
};

const PERIOD_OPTIONS = [
  { label: '3 months',  months: 3 },
  { label: '6 months',  months: 6 },
  { label: '1 year',    months: 12 },
  { label: '2 years',   months: 24 },
  { label: '3 years',   months: 36 },
  { label: '5 years',   months: 60 },
  { label: 'Custom',    months: 0 },
];

const ISSUE_TYPES = ['MANUFACTURING', 'ACCIDENTAL', 'WEAR_TEAR', 'OTHER'];
const RESOLUTION_TYPES = ['REPAIR', 'REPLACEMENT', 'REFUND'];
const CLAIM_STATUSES = ['IN_REVIEW', 'APPROVED', 'REJECTED', 'RESOLVED'];

// ─── Helpers ─────────────────────────────────────────────────────

function addMonths(dateStr: string, months: number): string {
  const d = new Date(dateStr);
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function fmtDate(s?: string) {
  if (!s) return '—';
  return new Date(s).toLocaleDateString('en-IN');
}

// ─── useDebounce ─────────────────────────────────────────────────

function useDebounce<T>(value: T, delay = 350): T {
  const [dv, setDv] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDv(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return dv;
}

// ─── SearchDropdown ───────────────────────────────────────────────

interface SearchDropdownProps {
  label: string;
  placeholder: string;
  value: string;
  onQueryChange: (q: string) => void;
  results: any[];
  labelKey: string;
  onSelect: (item: any) => void;
  required?: boolean;
}

function SearchDropdown({ label, placeholder, value, onQueryChange, results, labelKey, onSelect, required }: SearchDropdownProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handle(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, []);

  return (
    <div ref={ref} style={{ marginBottom: '14px', position: 'relative' }}>
      <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '5px' }}>
        {label}{required && ' *'}
      </label>
      <input
        style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-primary)', fontSize: '13px', color: 'var(--text-primary)', boxSizing: 'border-box' }}
        placeholder={placeholder}
        value={value}
        onChange={e => { onQueryChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        required={required}
      />
      {open && results.length > 0 && (
        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'var(--bg-primary)', border: '1px solid var(--border-light)', borderRadius: '8px', boxShadow: '0 4px 16px rgba(0,0,0,0.1)', zIndex: 100, maxHeight: '200px', overflowY: 'auto' }}>
          {results.map((item, i) => (
            <div
              key={item.id || i}
              onClick={() => { onSelect(item); setOpen(false); }}
              style={{ padding: '9px 14px', fontSize: '13px', cursor: 'pointer', borderBottom: '1px solid var(--border-light)', color: 'var(--text-primary)' }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-secondary)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
            >
              {item[labelKey]}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Modal Shell ─────────────────────────────────────────────────

function Modal({ title, onClose, children, width = 520 }: { title: string; onClose: () => void; children: React.ReactNode; width?: number }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg-primary)', borderRadius: '14px', width: `${width}px`, maxWidth: '95vw', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 8px 40px rgba(0,0,0,0.18)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 22px 14px', borderBottom: '1px solid var(--border-light)' }}>
          <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>{title}</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '2px' }}><X size={18} /></button>
        </div>
        <div style={{ padding: '20px 22px' }}>{children}</div>
      </div>
    </div>
  );
}

// ─── P8-A: RegisterWarrantyModal ──────────────────────────────────

function RegisterWarrantyModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const toast = useToast();

  // Product search
  const [productQ, setProductQ] = useState('');
  const [productResults, setProductResults] = useState<any[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const dProductQ = useDebounce(productQ);

  // Customer search
  const [customerQ, setCustomerQ] = useState('');
  const [customerResults, setCustomerResults] = useState<any[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<any>(null);
  const dCustomerQ = useDebounce(customerQ);

  const [orderId, setOrderId] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(today());
  const [periodMonths, setPeriodMonths] = useState(12);
  const [customMonths, setCustomMonths] = useState(1);
  const [coverageNotes, setCoverageNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Fetch products on debounced query
  useEffect(() => {
    if (!dProductQ) { setProductResults([]); return; }
    api.products.list({ search: dProductQ, is_active: true, page_size: 8 }).then((r: any) => {
      setProductResults(r.results || r || []);
    }).catch(() => {});
  }, [dProductQ]);

  // Fetch customers on debounced query
  useEffect(() => {
    if (!dCustomerQ) { setCustomerResults([]); return; }
    api.customers.list({ search: dCustomerQ, page_size: 8 }).then((r: any) => {
      setCustomerResults(r.results || r || []);
    }).catch(() => {});
  }, [dCustomerQ]);

  const effectiveMonths = periodMonths === 0 ? customMonths : periodMonths;
  const expiryDate = purchaseDate ? addMonths(purchaseDate, effectiveMonths) : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProduct || !selectedCustomer) {
      toast.error('Select a product and customer');
      return;
    }
    setSaving(true);
    try {
      await api.warranty.createRecord({
        product_id: selectedProduct.id,
        customer_id: selectedCustomer.id,
        ...(orderId ? { order_id: orderId } : {}),
        ...(serialNumber ? { serial_number: serialNumber } : {}),
        purchase_date: purchaseDate,
        warranty_period_months: effectiveMonths,
        ...(coverageNotes ? { coverage_notes: coverageNotes } : {}),
      });
      toast.success('Warranty registered successfully');
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || err?.message || 'Failed to register warranty');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Register Warranty" onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <SearchDropdown
          label="Product"
          placeholder="Search products…"
          value={selectedProduct ? selectedProduct.name : productQ}
          onQueryChange={q => { setProductQ(q); setSelectedProduct(null); }}
          results={productResults}
          labelKey="name"
          onSelect={item => { setSelectedProduct(item); setProductQ(item.name); }}
          required
        />

        <SearchDropdown
          label="Customer"
          placeholder="Search customers…"
          value={selectedCustomer ? (selectedCustomer.full_name || selectedCustomer.name || selectedCustomer.email) : customerQ}
          onQueryChange={q => { setCustomerQ(q); setSelectedCustomer(null); }}
          results={customerResults}
          labelKey={customerResults[0]?.full_name !== undefined ? 'full_name' : customerResults[0]?.name !== undefined ? 'name' : 'email'}
          onSelect={item => { setSelectedCustomer(item); setCustomerQ(item.full_name || item.name || item.email || ''); }}
          required
        />

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '5px' }}>Order ID (optional)</label>
            <input style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-primary)', fontSize: '13px', color: 'var(--text-primary)', boxSizing: 'border-box' }} value={orderId} onChange={e => setOrderId(e.target.value)} placeholder="ORD-…" />
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '5px' }}>Serial Number (optional)</label>
            <input style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-primary)', fontSize: '13px', color: 'var(--text-primary)', boxSizing: 'border-box' }} value={serialNumber} onChange={e => setSerialNumber(e.target.value)} placeholder="SN-…" />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '8px' }}>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '5px' }}>Purchase Date *</label>
            <input type="date" style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-primary)', fontSize: '13px', color: 'var(--text-primary)', boxSizing: 'border-box' }} value={purchaseDate} onChange={e => setPurchaseDate(e.target.value)} required />
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '5px' }}>Warranty Period *</label>
            <select style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-primary)', fontSize: '13px', color: 'var(--text-primary)', boxSizing: 'border-box' }} value={periodMonths} onChange={e => setPeriodMonths(Number(e.target.value))}>
              {PERIOD_OPTIONS.map(o => (
                <option key={o.months} value={o.months}>{o.label}</option>
              ))}
            </select>
          </div>
        </div>

        {periodMonths === 0 && (
          <div style={{ marginBottom: '8px' }}>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '5px' }}>Custom period (months) *</label>
            <input type="number" min={1} style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-primary)', fontSize: '13px', color: 'var(--text-primary)', boxSizing: 'border-box' }} value={customMonths} onChange={e => setCustomMonths(Math.max(1, Number(e.target.value)))} />
          </div>
        )}

        {expiryDate && (
          <div style={{ marginBottom: '14px', padding: '8px 12px', background: 'var(--bg-secondary)', borderRadius: '8px', fontSize: '12px', color: 'var(--text-secondary)' }}>
            Expires: <strong style={{ color: 'var(--text-primary)' }}>{fmtDate(expiryDate)}</strong>
          </div>
        )}

        <div style={{ marginBottom: '18px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '5px' }}>Coverage Notes (optional)</label>
          <textarea rows={3} style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-primary)', fontSize: '13px', color: 'var(--text-primary)', resize: 'vertical', boxSizing: 'border-box' }} value={coverageNotes} onChange={e => setCoverageNotes(e.target.value)} placeholder="What is covered…" />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
          <button type="button" className="nx-btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="nx-btn primary" disabled={saving}>{saving ? 'Registering…' : 'Register Warranty'}</button>
        </div>
      </form>
    </Modal>
  );
}

// ─── P8-B: FileClaimModal ────────────────────────────────────────

function FileClaimModal({ record, onClose, onSuccess }: { record: WarrantyRecord; onClose: () => void; onSuccess: () => void }) {
  const toast = useToast();
  const [issue, setIssue] = useState('');
  const [issueType, setIssueType] = useState('MANUFACTURING');
  const [preferredResolution, setPreferredResolution] = useState('REPAIR');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!issue.trim()) { toast.error('Issue description is required'); return; }
    setSaving(true);
    try {
      await api.warranty.createClaim({
        warranty_record_id: record.id,
        issue,
        issue_type: issueType,
        preferred_resolution: preferredResolution,
      });
      toast.success('Claim filed successfully');
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || err?.message || 'Failed to file claim');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={`File Claim — ${record.product_name || record.id.slice(0, 8)}`} onClose={onClose} width={480}>
      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: '14px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '5px' }}>Issue Description *</label>
          <textarea rows={4} style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-primary)', fontSize: '13px', color: 'var(--text-primary)', resize: 'vertical', boxSizing: 'border-box' }} value={issue} onChange={e => setIssue(e.target.value)} placeholder="Describe the issue…" required />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '20px' }}>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '5px' }}>Issue Type *</label>
            <select style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-primary)', fontSize: '13px', color: 'var(--text-primary)', boxSizing: 'border-box' }} value={issueType} onChange={e => setIssueType(e.target.value)}>
              {ISSUE_TYPES.map(t => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '5px' }}>Preferred Resolution *</label>
            <select style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-primary)', fontSize: '13px', color: 'var(--text-primary)', boxSizing: 'border-box' }} value={preferredResolution} onChange={e => setPreferredResolution(e.target.value)}>
              {RESOLUTION_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
          <button type="button" className="nx-btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="nx-btn primary" disabled={saving}>{saving ? 'Submitting…' : 'File Claim'}</button>
        </div>
      </form>
    </Modal>
  );
}

// ─── P8-C: WarrantyDetailPanel ────────────────────────────────────

function WarrantyDetailPanel({ record, onClose, onRefresh }: { record: WarrantyRecord; onClose: () => void; onRefresh: () => void }) {
  const toast = useToast();
  const [claims, setClaims] = useState<WarrantyClaim[]>([]);
  const [loadingClaims, setLoadingClaims] = useState(true);
  const [showFileModal, setShowFileModal] = useState(false);
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});

  const tone = STATUS_TONE[record.status || ''] || { label: record.status || '—', tone: 'blue' };

  const loadClaims = useCallback(async () => {
    setLoadingClaims(true);
    try {
      const res: any = await api.warranty.listClaims({ warranty_record: record.id });
      const list = res.results || res || [];
      setClaims(list);
      const notes: Record<string, string> = {};
      list.forEach((c: WarrantyClaim) => { notes[c.id] = c.resolution_notes || ''; });
      setResolutionNotes(notes);
    } catch {
      // silent
    } finally {
      setLoadingClaims(false);
    }
  }, [record.id]);

  useEffect(() => { loadClaims(); }, [loadClaims]);

  async function updateClaimStatus(claim: WarrantyClaim, status: string) {
    try {
      await api.warranty.updateClaim(claim.id, { status });
      toast.success('Claim status updated');
      loadClaims();
    } catch (err: any) {
      toast.error(err?.message || 'Update failed');
    }
  }

  async function saveResolutionNotes(claim: WarrantyClaim) {
    const notes = resolutionNotes[claim.id] ?? '';
    if (notes === (claim.resolution_notes || '')) return;
    try {
      await api.warranty.updateClaim(claim.id, { resolution_notes: notes });
      toast.success('Notes saved');
      loadClaims();
    } catch (err: any) {
      toast.error(err?.message || 'Save failed');
    }
  }

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.3)', zIndex: 900 }} onClick={onClose} />
      <div style={{ position: 'fixed', top: 0, right: 0, bottom: 0, width: '480px', maxWidth: '95vw', background: 'var(--bg-primary)', boxShadow: '-4px 0 32px rgba(0,0,0,0.12)', zIndex: 950, display: 'flex', flexDirection: 'column', overflowY: 'auto' }}>
        {/* Header */}
        <div style={{ padding: '20px 22px 16px', borderBottom: '1px solid var(--border-light)', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>{record.product_name || '—'}</div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px' }}>{record.customer_name || '—'}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
              {record.serial_number && <span>SN: {record.serial_number}</span>}
              <span>Purchased: {fmtDate(record.purchase_date)}</span>
              <span>Expires: {fmtDate(record.warranty_expires_at)}</span>
            </div>
            <div style={{ marginTop: '8px' }}>
              <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '20px', background: `var(--${tone.tone}-light)`, color: `var(--${tone.tone}-dark)` }}>{tone.label}</span>
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '2px', flexShrink: 0 }}><X size={18} /></button>
        </div>

        {/* Claims section */}
        <div style={{ flex: 1, padding: '20px 22px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
            <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>Claims</div>
            <button className="nx-btn" style={{ fontSize: '12px', padding: '5px 12px' }} onClick={() => setShowFileModal(true)}>
              <Plus size={12} /> File New Claim
            </button>
          </div>

          {loadingClaims ? (
            <div>{[0,1].map(i => <div key={i} className="nx-skeleton" style={{ height: '80px', borderRadius: '8px', marginBottom: '8px' }} />)}</div>
          ) : claims.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-muted)', fontSize: '13px' }}>No claims filed yet</div>
          ) : (
            claims.map(claim => (
              <div key={claim.id} style={{ border: '1px solid var(--border-light)', borderRadius: '10px', padding: '14px', marginBottom: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <div>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '2px' }}>{claim.issue_type?.replace('_', ' ')} — {claim.preferred_resolution}</div>
                    <div style={{ fontSize: '13px', color: 'var(--text-primary)' }}>{claim.issue}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>{fmtDate(claim.created_at)}</div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                  <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>Status:</label>
                  <select
                    style={{ fontSize: '12px', padding: '4px 8px', borderRadius: '6px', border: '1px solid var(--border-light)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                    value={claim.status || ''}
                    onChange={e => updateClaimStatus(claim, e.target.value)}
                  >
                    {CLAIM_STATUSES.map(s => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Resolution Notes</label>
                  <textarea
                    rows={2}
                    style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid var(--border-light)', background: 'var(--bg-primary)', fontSize: '12px', color: 'var(--text-primary)', resize: 'vertical', boxSizing: 'border-box' }}
                    value={resolutionNotes[claim.id] ?? ''}
                    onChange={e => setResolutionNotes(prev => ({ ...prev, [claim.id]: e.target.value }))}
                    onBlur={() => saveResolutionNotes(claim)}
                    placeholder="Add resolution notes…"
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {showFileModal && (
        <FileClaimModal
          record={record}
          onClose={() => setShowFileModal(false)}
          onSuccess={() => { loadClaims(); onRefresh(); }}
        />
      )}
    </>
  );
}

// ─── P8-D: ExpiryBatchesTab ───────────────────────────────────────

function ExpiryBatchesTab() {
  const toast = useToast();
  const [batches, setBatches] = useState<ExpiryBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [notifying, setNotifying] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await api.warranty.listExpiryBatches();
      setBatches(res.results || res || []);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Group batches by window (30d / 60d / 90d)
  const windows = [
    { key: '30', label: 'Expiring in 30 days' },
    { key: '60', label: 'Expiring in 60 days' },
    { key: '90', label: 'Expiring in 90 days' },
  ];

  async function notify(id: string) {
    setNotifying(id);
    try {
      await api.warranty.notifyBatch(id);
      toast.success('Renewal reminder sent');
      load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to send reminder');
    } finally {
      setNotifying(null);
    }
  }

  const getBatchForWindow = (windowKey: string) =>
    batches.filter(b => String(b.expiry_window) === windowKey);

  if (loading) {
    return (
      <div style={{ padding: '24px' }}>
        {[0,1,2].map(i => <div key={i} className="nx-skeleton" style={{ height: '80px', borderRadius: '10px', marginBottom: '12px' }} />)}
      </div>
    );
  }

  return (
    <div style={{ padding: '8px 0' }}>
      {windows.map(w => {
        const windowBatches = getBatchForWindow(w.key);
        return (
          <div key={w.key} style={{ marginBottom: '20px' }}>
            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '10px', padding: '0 2px' }}>{w.label}</div>
            {windowBatches.length === 0 ? (
              <div style={{ padding: '20px 16px', background: 'var(--bg-secondary)', borderRadius: '10px', fontSize: '13px', color: 'var(--text-muted)', textAlign: 'center' }}>No warranties expiring in this window</div>
            ) : (
              windowBatches.map(batch => (
                <div key={batch.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', background: 'var(--bg-secondary)', borderRadius: '10px', marginBottom: '8px', border: '1px solid var(--border-light)' }}>
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>{batch.count ?? 0} warranties</div>
                    {(batch.date_from || batch.date_to) && (
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {fmtDate(batch.date_from)} – {fmtDate(batch.date_to)}
                      </div>
                    )}
                  </div>
                  <button
                    className="nx-btn"
                    style={{ fontSize: '12px', padding: '6px 14px', display: 'flex', alignItems: 'center', gap: '6px' }}
                    onClick={() => notify(batch.id)}
                    disabled={notifying === batch.id}
                  >
                    <Bell size={12} />
                    {notifying === batch.id ? 'Sending…' : 'Send Renewal Reminder'}
                  </button>
                </div>
              ))
            )}
          </div>
        );
      })}
      {batches.length === 0 && !loading && (
        <div style={{ textAlign: 'center', padding: '48px 0', color: 'var(--text-muted)', fontSize: '13px' }}>
          <ShieldCheck size={32} style={{ opacity: 0.3, margin: '0 auto 10px' }} />
          No expiry batches found
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────

export default function Warranty() {
  const [records, setRecords] = useState<WarrantyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'records' | 'expiry'>('records');
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [fileClaimRecord, setFileClaimRecord] = useState<WarrantyRecord | null>(null);
  const [detailRecord, setDetailRecord] = useState<WarrantyRecord | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res: any = await api.warranty.listRecords();
      setRecords(res.results || res || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load warranty data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const activeClaims = records.filter(r => ['CLAIM_SUBMITTED', 'IN_REVIEW'].includes(r.status || '')).length;
  const approved = records.filter(r => r.status === 'APPROVED' || r.status === 'RESOLVED').length;
  const rejected = records.filter(r => r.status === 'REJECTED' || r.status === 'EXPIRED').length;

  return (
    <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>
      <div className="nx-page-head">
        <div>
          <div className="nx-page-title">Warranty Management</div>
          <div className="nx-page-sub">Track product warranties, handle claims and reconcile replacements</div>
        </div>
        <div className="nx-page-actions">
          <button className="nx-btn" onClick={load}>
            <RefreshCw size={13} /> Refresh
          </button>
          <button className="nx-btn primary" onClick={() => setShowRegisterModal(true)}>
            <Plus size={13} /> Register Warranty
          </button>
        </div>
      </div>

      <div className="nx-kpi-grid">
        {[
          { label: 'Total Records', value: records.length, icon: ShieldCheck, tone: 'purple' },
          { label: 'Active Claims', value: activeClaims, icon: Clock, tone: 'lemon' },
          { label: 'Approved', value: approved, icon: CheckCircle, tone: 'green' },
          { label: 'Rejected/Expired', value: rejected, icon: AlertTriangle, tone: 'red' },
        ].map((k, i) => {
          const Icon = k.icon;
          return (
            <div key={i} className="nx-kpi-card">
              <div className="nx-kpi-head">
                <div className="nx-kpi-label">{k.label}</div>
                <div className={`nx-kpi-icon ${k.tone}`}><Icon /></div>
              </div>
              <div className="nx-kpi-value">{k.value}</div>
            </div>
          );
        })}
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '4px', marginBottom: '16px', borderBottom: '1px solid var(--border-light)', paddingBottom: '0' }}>
        {([['records', 'Warranty Records'], ['expiry', 'Expiry Batches']] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            style={{ padding: '8px 18px', fontSize: '13px', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', borderBottom: tab === key ? '2px solid var(--accent)' : '2px solid transparent', color: tab === key ? 'var(--accent)' : 'var(--text-secondary)', marginBottom: '-1px' }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'expiry' ? (
        <div className="nx-card">
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">Expiry Batches</div>
              <div className="nx-card-sub">Warranties expiring soon grouped by window</div>
            </div>
          </div>
          <div className="nx-card-body">
            <ExpiryBatchesTab />
          </div>
        </div>
      ) : (
        <div className="nx-card">
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">Warranty Records</div>
              <div className="nx-card-sub">Customer registrations and active claims</div>
            </div>
          </div>
          <div className="nx-card-body p0">
            {loading ? (
              <div style={{ padding: '24px' }}>
                {[0, 1, 2, 3].map(i => (
                  <div key={i} className="nx-skeleton" style={{ height: '44px', borderRadius: '8px', marginBottom: '8px' }} />
                ))}
              </div>
            ) : error ? (
              <div style={{ margin: '16px', padding: '14px 18px', background: 'var(--red-light)', color: 'var(--red-dark)', borderRadius: '10px' }}>
                {error}
              </div>
            ) : records.length === 0 ? (
              <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                <ShieldCheck size={36} style={{ opacity: 0.3, margin: '0 auto 10px' }} />
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>No warranty records</div>
                <div style={{ fontSize: '12px', marginTop: '4px' }}>Registrations and claims will appear here</div>
                <button className="nx-btn primary" style={{ marginTop: '14px' }} onClick={() => setShowRegisterModal(true)}>
                  <Plus size={13} /> Register First Warranty
                </button>
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-light)' }}>
                    {['Claim #', 'Product', 'Customer', 'Purchased', 'Expires', 'Status', 'Actions'].map(h => (
                      <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {records.map(r => {
                    const tone = STATUS_TONE[r.status || ''] || { label: r.status || '—', tone: 'blue' };
                    return (
                      <tr
                        key={r.id}
                        style={{ borderBottom: '1px solid var(--border-light)', cursor: 'pointer' }}
                        onClick={() => setDetailRecord(r)}
                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-secondary)')}
                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                      >
                        <td style={{ padding: '13px 16px', fontSize: '13px', fontFamily: 'var(--mono)', fontWeight: 600 }}>{r.claim_number || r.id.slice(0, 8)}</td>
                        <td style={{ padding: '13px 16px', fontSize: '13px' }}>{r.product_name || '—'}</td>
                        <td style={{ padding: '13px 16px', fontSize: '13px', color: 'var(--text-secondary)' }}>{r.customer_name || '—'}</td>
                        <td style={{ padding: '13px 16px', fontSize: '12px', color: 'var(--text-muted)' }}>{fmtDate(r.purchase_date)}</td>
                        <td style={{ padding: '13px 16px', fontSize: '12px', color: 'var(--text-muted)' }}>{fmtDate(r.warranty_expires_at)}</td>
                        <td style={{ padding: '13px 16px' }}>
                          <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '20px', background: `var(--${tone.tone}-light)`, color: `var(--${tone.tone}-dark)` }}>{tone.label}</span>
                        </td>
                        <td style={{ padding: '13px 16px' }} onClick={e => e.stopPropagation()}>
                          <button
                            className="nx-btn"
                            style={{ fontSize: '11px', padding: '4px 10px', display: 'flex', alignItems: 'center', gap: '5px' }}
                            onClick={() => setFileClaimRecord(r)}
                          >
                            <FileText size={11} /> File Claim
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Modals / Panels */}
      {showRegisterModal && (
        <RegisterWarrantyModal
          onClose={() => setShowRegisterModal(false)}
          onSuccess={load}
        />
      )}

      {fileClaimRecord && (
        <FileClaimModal
          record={fileClaimRecord}
          onClose={() => setFileClaimRecord(null)}
          onSuccess={load}
        />
      )}

      {detailRecord && (
        <WarrantyDetailPanel
          record={detailRecord}
          onClose={() => setDetailRecord(null)}
          onRefresh={load}
        />
      )}
    </div>
  );
}
