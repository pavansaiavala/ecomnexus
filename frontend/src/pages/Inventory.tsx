import { useState, useEffect, useCallback } from 'react';
import { Loader2, Plus, Search, ArrowRight, Package, AlertCircle, CheckCircle, X } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../contexts/ToastContext';
import DemandForecast from '../components/inventory/DemandForecast';

type InvTab = 'overview' | 'ledger' | 'reorder' | 'transfers' | 'adjustments' | 'reserved';

const TABS = [
  { id: 'overview' as InvTab,     label: 'Stock' },
  { id: 'ledger' as InvTab,       label: 'Ledger' },
  { id: 'reorder' as InvTab,      label: 'Reorder Rules' },
  { id: 'transfers' as InvTab,    label: 'Transfers' },
  { id: 'adjustments' as InvTab,  label: 'Adjustments' },
  { id: 'reserved' as InvTab,     label: 'Reserved' },
];

// ─── Threshold Inline Edit ────────────────────────────────────────────────────
function ThresholdEdit({ bucketId, value, onSaved }: { bucketId: string; value: number; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(String(value));
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  const save = async () => {
    if (!val.trim() || isNaN(Number(val))) return;
    setSaving(true);
    try {
      await api.inventory.updateStockBalance(bucketId, { low_stock_threshold: Number(val), reorder_point: Number(val) });
      success('Threshold updated');
      setEditing(false);
      onSaved();
    } catch { toastError('Failed to save threshold'); }
    finally { setSaving(false); }
  };

  if (!editing) {
    return (
      <span
        onClick={() => setEditing(true)}
        style={{ cursor: 'pointer', padding: '2px 6px', borderRadius: 4, border: '1px dashed var(--border)', fontSize: 12, color: 'var(--text-secondary)' }}
        title="Click to edit threshold"
      >
        {value}
      </span>
    );
  }

  return (
    <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
      <input
        autoFocus
        type="number"
        min="0"
        value={val}
        onChange={e => setVal(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false); }}
        style={{ width: 60, padding: '2px 6px', fontSize: 12, border: '1px solid var(--purple)', borderRadius: 4 }}
      />
      <button onClick={save} disabled={saving} style={{ padding: '2px 6px', fontSize: 11, background: 'var(--purple)', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>
        {saving ? '…' : '✓'}
      </button>
      <button onClick={() => setEditing(false)} style={{ padding: '2px 6px', fontSize: 11, background: 'var(--cream2)', border: 'none', borderRadius: 4, cursor: 'pointer' }}>✕</button>
    </div>
  );
}

// ─── Stock Adjustment Modal ────────────────────────────────────────────────────
function AdjustmentModal({ onClose, onDone, initialSku, initialWarehouseId }: { onClose: () => void; onDone: () => void; initialSku?: string; initialWarehouseId?: string }) {
  const [form, setForm] = useState({ sku: initialSku || '', warehouse_id: initialWarehouseId || '', reason: 'DAMAGED', adjustment_type: 'INCREASE', quantity: '', notes: '' });
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  useEffect(() => {
    api.wms.listWarehouses().then((d: any) => setWarehouses(d?.results || d || [])).catch(() => {});
  }, []);

  const setF = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));
  const handleSubmit = async () => {
    if (!form.sku.trim() || !form.quantity) { toastError('SKU and quantity are required'); return; }
    setSaving(true);
    try {
      await api.inventory.adjust({
        sku: form.sku,
        warehouse_id: form.warehouse_id,
        quantity: Number(form.quantity),
        reason: form.reason,
        adjustment_type: form.adjustment_type,
        notes: form.notes,
      });
      success('Stock adjustment recorded');
      onDone();
      onClose();
    } catch { toastError('Adjustment failed'); }
    finally { setSaving(false); }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: 24, width: 440, boxShadow: 'var(--shadow-lg)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700 }}>Stock Adjustment</h3>
          <button onClick={onClose} className="icon-btn"><X size={14} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label className="nx-label">SKU *</label>
            <input value={form.sku} onChange={e => setF('sku', e.target.value)} className="nx-input" placeholder="PROD-001-RED" />
          </div>
          <div>
            <label className="nx-label">Warehouse</label>
            <select value={form.warehouse_id} onChange={e => setF('warehouse_id', e.target.value)} className="nx-input">
              <option value="">— Select Warehouse —</option>
              {warehouses.map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </div>
          <div>
            <label className="nx-label">Adjustment Type</label>
            <select value={form.adjustment_type} onChange={e => setF('adjustment_type', e.target.value)} className="nx-input">
              <option value="INCREASE">Increase (+)</option>
              <option value="DECREASE">Decrease (−)</option>
              <option value="SET">Set Absolute</option>
            </select>
          </div>
          <div>
            <label className="nx-label">Reason</label>
            <select value={form.reason} onChange={e => setF('reason', e.target.value)} className="nx-input">
              {[
                { value: 'DAMAGED', label: 'Damaged' },
                { value: 'RECEIVED', label: 'Received' },
                { value: 'AUDIT', label: 'Audit' },
                { value: 'RETURN_RESTOCK', label: 'Return Restock' },
                { value: 'OTHER', label: 'Other' },
              ].map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label className="nx-label">Quantity *</label>
            <input type="number" min="1" value={form.quantity} onChange={e => setF('quantity', e.target.value)} className="nx-input" />
          </div>
          <div>
            <label className="nx-label">Notes</label>
            <textarea value={form.notes} onChange={e => setF('notes', e.target.value)} rows={2} className="nx-input" style={{ resize: 'none' }} />
          </div>
          <button onClick={handleSubmit} disabled={saving} className="nx-btn nx-btn-primary nx-btn-block">
            {saving ? 'Saving…' : 'Record Adjustment'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Transfer Order Modal ─────────────────────────────────────────────────────
function TransferModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ from_warehouse: '', to_warehouse: '', sku: '', quantity: '', notes: '', priority: 'NORMAL' });
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  useEffect(() => {
    api.wms.listWarehouses().then((d: any) => setWarehouses(d?.results || d || [])).catch(() => {});
  }, []);

  const setF = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = async () => {
    if (!form.from_warehouse || !form.to_warehouse || !form.sku.trim() || !form.quantity) {
      toastError('All fields except notes are required');
      return;
    }
    if (form.from_warehouse === form.to_warehouse) {
      toastError('Source and destination warehouses must be different');
      return;
    }
    setSaving(true);
    try {
      await api.inventory.createTransfer({
        from_warehouse: form.from_warehouse,
        to_warehouse: form.to_warehouse,
        sku: form.sku,
        quantity: Number(form.quantity),
        notes: form.notes,
        priority: form.priority,
      });
      success('Transfer order created');
      onDone();
      onClose();
    } catch { toastError('Failed to create transfer'); }
    finally { setSaving(false); }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: 24, width: 480, boxShadow: 'var(--shadow-lg)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700 }}>Create Transfer Order</h3>
          <button onClick={onClose} className="icon-btn"><X size={14} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label className="nx-label">From Warehouse *</label>
              <select value={form.from_warehouse} onChange={e => setF('from_warehouse', e.target.value)} className="nx-input">
                <option value="">— Select —</option>
                {warehouses.map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
            <div>
              <label className="nx-label">To Warehouse *</label>
              <select value={form.to_warehouse} onChange={e => setF('to_warehouse', e.target.value)} className="nx-input">
                <option value="">— Select —</option>
                {warehouses.map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="nx-label">SKU *</label>
            <input value={form.sku} onChange={e => setF('sku', e.target.value)} className="nx-input" placeholder="PROD-001-RED" />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
            <div>
              <label className="nx-label">Quantity *</label>
              <input type="number" min="1" value={form.quantity} onChange={e => setF('quantity', e.target.value)} className="nx-input" />
            </div>
            <div>
              <label className="nx-label">Priority</label>
              <select value={form.priority} onChange={e => setF('priority', e.target.value)} className="nx-input">
                <option value="LOW">Low</option>
                <option value="NORMAL">Normal</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>
          </div>
          <div>
            <label className="nx-label">Notes</label>
            <textarea value={form.notes} onChange={e => setF('notes', e.target.value)} rows={2} className="nx-input" style={{ resize: 'none' }} />
          </div>
          <button onClick={handleSubmit} disabled={saving} className="nx-btn nx-btn-primary nx-btn-block">
            {saving ? 'Creating…' : 'Create Transfer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Reorder Rule Modal ───────────────────────────────────────────────────────
function ReorderRuleModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ sku: '', reorder_point: '', reorder_quantity: '', lead_time_days: '', supplier: '', is_active: true });
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  const setF = (k: string, v: any) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = async () => {
    if (!form.sku.trim() || !form.reorder_point || !form.reorder_quantity) {
      toastError('SKU, reorder point and quantity are required');
      return;
    }
    setSaving(true);
    try {
      await api.inventory.createReorderRule({
        sku: form.sku,
        reorder_point: Number(form.reorder_point),
        reorder_qty: Number(form.reorder_quantity),
        lead_time_days: form.lead_time_days ? Number(form.lead_time_days) : null,
        supplier: form.supplier || null,
        is_active: form.is_active,
      });
      success('Reorder rule created');
      onDone();
      onClose();
    } catch { toastError('Failed to create reorder rule'); }
    finally { setSaving(false); }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: 24, width: 440, boxShadow: 'var(--shadow-lg)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700 }}>Create Reorder Rule</h3>
          <button onClick={onClose} className="icon-btn"><X size={14} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label className="nx-label">SKU *</label>
            <input value={form.sku} onChange={e => setF('sku', e.target.value)} className="nx-input" placeholder="PROD-001-RED" />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label className="nx-label">Reorder Point *</label>
              <input type="number" min="0" value={form.reorder_point} onChange={e => setF('reorder_point', e.target.value)} className="nx-input" placeholder="10" />
            </div>
            <div>
              <label className="nx-label">Reorder Qty *</label>
              <input type="number" min="1" value={form.reorder_quantity} onChange={e => setF('reorder_quantity', e.target.value)} className="nx-input" placeholder="100" />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label className="nx-label">Lead Time (days)</label>
              <input type="number" min="0" value={form.lead_time_days} onChange={e => setF('lead_time_days', e.target.value)} className="nx-input" placeholder="7" />
            </div>
            <div>
              <label className="nx-label">Supplier</label>
              <input value={form.supplier} onChange={e => setF('supplier', e.target.value)} className="nx-input" placeholder="Supplier name" />
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0' }}>
            <input type="checkbox" checked={form.is_active} onChange={e => setF('is_active', e.target.checked)} id="is_active" />
            <label htmlFor="is_active" style={{ fontSize: 13, cursor: 'pointer' }}>Active</label>
          </div>
          <button onClick={handleSubmit} disabled={saving} className="nx-btn nx-btn-primary nx-btn-block">
            {saving ? 'Saving…' : 'Create Rule'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Overview Tab (Stock balances) ────────────────────────────────────────────
const OverviewTab = () => {
  const [buckets, setBuckets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adjTarget, setAdjTarget] = useState<{ sku: string; warehouseId: string } | null>(null);
  const [showTransfer, setShowTransfer] = useState(false);
  const showAdj = adjTarget !== null;
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    const params: Record<string, unknown> = { page_size: 100 };
    if (debouncedQuery) params.search = debouncedQuery;
    api.inventory.list(params)
      .then((d: any) => setBuckets(d?.results || []))
      .catch((e: any) => setError(e?.message || 'Failed to load stock'))
      .finally(() => setLoading(false));
  }, [debouncedQuery]);

  useEffect(load, [load]);

  const active = buckets.filter(b => (b.available_quantity || 0) > 0).length;
  const low = buckets.filter(b => { const q = b.available_quantity || 0; return q > 0 && q < 10; }).length;
  const out = buckets.filter(b => (b.available_quantity || 0) === 0).length;

  return (
    <>
      <div className="nx-kpi-grid">
        {[
          { label: 'Total SKUs', value: buckets.length, tone: 'purple' as const, icon: Package },
          { label: 'In Stock',   value: active,         tone: 'green'  as const, icon: CheckCircle },
          { label: 'Low Stock',  value: low,            tone: 'lemon'  as const, icon: AlertCircle },
          { label: 'Out of Stock', value: out,          tone: 'red'    as const, icon: AlertCircle },
        ].map((k, i) => (
          <div key={i} className="nx-kpi-card">
            <div className="nx-kpi-head">
              <span className="nx-kpi-label">{k.label}</span>
              <div className={`nx-kpi-icon ${k.tone}`}><k.icon /></div>
            </div>
            <div className="nx-kpi-value">{k.value}</div>
          </div>
        ))}
      </div>

      {error && (
        <div className="nx-error-banner" style={{ marginBottom: 12 }}>
          <AlertCircle size={16} /><span>{error}</span>
          <button onClick={load} className="nx-pagination-btn" style={{ marginLeft: 'auto' }}>Retry</button>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 12 }}>
        <div style={{ position: 'relative', width: 280 }}>
          <Search size={14} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search SKU, warehouse…" className="input" />
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => setShowTransfer(true)} className="nx-btn">
            <ArrowRight size={14} /> Transfer
          </button>
          <button onClick={() => setAdjTarget({ sku: '', warehouseId: '' })} className="nx-btn nx-btn-primary">
            <Plus size={14} /> Adjust Stock
          </button>
        </div>
      </div>

      <div className="nx-table-card">
        <table className="data-table">
          <thead>
            <tr>
              {['SKU', 'Warehouse', 'Available', 'Reserved', 'In Transit', 'Total', 'Status', 'Threshold', 'Actions'].map(h => <th key={h}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {loading && Array.from({ length: 6 }).map((_, i) => (
              <tr key={`sk-${i}`}><td colSpan={9} style={{ padding: 0 }}>
                <div className="nx-skeleton" style={{ height: 44, margin: '6px 16px' }} />
              </td></tr>
            ))}
            {!loading && !error && buckets.length === 0 && (
              <tr><td colSpan={9} className="nx-table-state">
                <Package size={28} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
                <div style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>No inventory data</div>
              </td></tr>
            )}
            {!loading && buckets.map(b => {
              const avail = b.available_quantity || 0;
              const statusClass = avail === 0 ? 'badge-cancelled' : avail < 10 ? 'badge-processing' : 'badge-delivered';
              const statusLabel = avail === 0 ? 'Out of Stock' : avail < 10 ? 'Low Stock' : 'In Stock';
              const cellBg = avail === 0 ? 'var(--red-soft)' : avail < 10 ? 'var(--lemon-soft)' : undefined;
              const cellColor = avail === 0 ? 'var(--red-dark)' : avail < 10 ? 'var(--lemon-dark)' : 'var(--text-primary)';
              return (
                <tr key={b.id}>
                  <td style={{ fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--purple-dark)', fontSize: 12 }}>{b.sku}</td>
                  <td style={{ color: 'var(--text-secondary)' }}>{b.warehouse_name || b.warehouse || '—'}</td>
                  <td style={{ fontWeight: 700, color: cellColor, background: cellBg }}>{avail}</td>
                  <td>{b.reserved_quantity || 0}</td>
                  <td>{b.in_transit_quantity || 0}</td>
                  <td style={{ fontWeight: 600 }}>{avail + (b.reserved_quantity || 0) + (b.in_transit_quantity || 0)}</td>
                  <td>
                    <span className={`badge ${statusClass}`}>
                      <span className="badge-dot" />{statusLabel}
                    </span>
                  </td>
                  <td>
                    <ThresholdEdit bucketId={b.id} value={b.low_stock_threshold ?? b.reorder_point ?? 10} onSaved={load} />
                  </td>
                  <td>
                    <button
                      className="nx-btn"
                      style={{ padding: '4px 10px', fontSize: 12 }}
                      onClick={() => setAdjTarget({ sku: b.sku, warehouseId: b.warehouse_id || b.warehouse || '' })}
                    >
                      Adjust
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {adjTarget !== null && (
        <AdjustmentModal
          onClose={() => setAdjTarget(null)}
          onDone={load}
          initialSku={adjTarget.sku}
          initialWarehouseId={adjTarget.warehouseId}
        />
      )}
      {showTransfer && <TransferModal onClose={() => setShowTransfer(false)} onDone={load} />}
    </>
  );
};

// ─── Ledger Tab ───────────────────────────────────────────────────────────────
const LedgerTab = () => {
  const [entries, setEntries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    // TODO: api.ts exposes `inventory.getTransactions` — using it to surface stock ledger entries until a dedicated ledger endpoint exists.
    api.inventory.getTransactions({ page_size: 50, ordering: '-created_at', search: searchQuery || undefined })
      .then((d: any) => setEntries(d?.results || []))
      .catch((e: any) => setError(e?.message || 'Failed to load ledger'))
      .finally(() => setLoading(false));
  }, [searchQuery]);

  useEffect(() => { load(); }, [load]);

  const movClass: Record<string, string> = {
    INBOUND_PO:     'badge-confirmed',
    OUTBOUND_ORDER: 'badge-pending',
    RETURN:         'badge-shipped',
    MANUAL_ADD:     'badge-delivered',
    MANUAL_REMOVE:  'badge-cancelled',
    DAMAGED:        'badge-processing',
    FOUND:          'badge-confirmed',
    EXPIRED:        'badge-cancelled',
    TRANSFER_IN:    'badge-delivered',
    TRANSFER_OUT:   'badge-cancelled',
  };

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
        <div style={{ position: 'relative', width: 280 }}>
          <Search size={14} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search SKU…" className="input" />
        </div>
      </div>
      {error && (
        <div className="nx-error-banner" style={{ marginBottom: 12 }}>
          <AlertCircle size={16} /><span>{error}</span>
          <button onClick={load} className="nx-pagination-btn" style={{ marginLeft: 'auto' }}>Retry</button>
        </div>
      )}
      <div className="nx-table-card">
        <table className="data-table">
          <thead>
            <tr>
              {['Date', 'SKU', 'Warehouse', 'Movement', 'Qty', 'Reference', 'Notes'].map(h => <th key={h}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {loading && Array.from({ length: 5 }).map((_, i) => (
              <tr key={`sk-${i}`}><td colSpan={7} style={{ padding: 0 }}>
                <div className="nx-skeleton" style={{ height: 44, margin: '6px 16px' }} />
              </td></tr>
            ))}
            {!loading && !error && entries.length === 0 && (
              <tr><td colSpan={7} className="nx-table-state">No ledger entries</td></tr>
            )}
            {!loading && entries.map(e => {
              const cls = movClass[e.movement_type] || 'badge-pending';
              return (
                <tr key={e.id}>
                  <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{e.created_at ? new Date(e.created_at).toLocaleDateString('en-IN') : '—'}</td>
                  <td style={{ fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--purple-dark)', fontSize: 12 }}>{e.sku}</td>
                  <td style={{ color: 'var(--text-secondary)' }}>{e.warehouse_name || e.warehouse || '—'}</td>
                  <td><span className={`badge ${cls}`}><span className="badge-dot" />{e.movement_type}</span></td>
                  <td style={{ fontWeight: 700, color: (e.quantity || 0) > 0 ? 'var(--green-dark)' : 'var(--red-dark)' }}>
                    {(e.quantity || 0) > 0 ? `+${e.quantity}` : e.quantity}
                  </td>
                  <td style={{ fontFamily: 'var(--mono)', fontSize: 11.5, color: 'var(--blue-dark)' }}>{e.reference || '—'}</td>
                  <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>{e.notes || '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
};

// ─── Reorder Tab ──────────────────────────────────────────────────────────────
const ReorderTab = () => {
  const [rules, setRules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    api.inventory.listReorderRules({ page_size: 100 })
      .then((d: any) => setRules(d?.results || []))
      .catch((e: any) => setError(e?.message || 'Failed to load reorder rules'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleActive = async (id: number | string, current: boolean) => {
    try {
      await api.inventory.updateReorderRule(String(id), { is_active: !current });
      success(`Rule ${current ? 'deactivated' : 'activated'}`);
      load();
    } catch { toastError('Failed to update rule'); }
  };

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
        <button onClick={() => setShowCreate(true)} className="nx-btn nx-btn-primary">
          <Plus size={14} /> Add Rule
        </button>
      </div>
      {error && (
        <div className="nx-error-banner" style={{ marginBottom: 12 }}>
          <AlertCircle size={16} /><span>{error}</span>
          <button onClick={load} className="nx-pagination-btn" style={{ marginLeft: 'auto' }}>Retry</button>
        </div>
      )}
      <div className="nx-table-card">
        <table className="data-table">
          <thead>
            <tr>
              {['SKU', 'Reorder Point', 'Reorder Qty', 'Lead Time', 'Supplier', 'Active', 'AI Forecast', 'Actions'].map(h => <th key={h}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {loading && Array.from({ length: 4 }).map((_, i) => (
              <tr key={`sk-${i}`}><td colSpan={8} style={{ padding: 0 }}>
                <div className="nx-skeleton" style={{ height: 44, margin: '6px 16px' }} />
              </td></tr>
            ))}
            {!loading && !error && rules.length === 0 && (
              <tr><td colSpan={8} className="nx-table-state">No reorder rules configured</td></tr>
            )}
            {!loading && rules.map(r => (
              <tr key={r.id}>
                <td style={{ fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--purple-dark)', fontSize: 12 }}>{r.sku}</td>
                <td style={{ fontWeight: 600 }}>{r.reorder_point}</td>
                <td>{r.reorder_qty ?? r.reorder_quantity}</td>
                <td>{r.lead_time_days ? `${r.lead_time_days} days` : '—'}</td>
                <td style={{ fontSize: 12 }}>{r.supplier || '—'}</td>
                <td>
                  <span className={`badge ${r.is_active ? 'badge-delivered' : 'badge-cancelled'}`}>
                    <span className="badge-dot" />{r.is_active ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td><DemandForecast sku={r.sku} /></td>
                <td>
                  <button onClick={() => toggleActive(r.id, r.is_active)}
                    className="nx-btn" style={{ padding: '6px 12px', fontSize: 12 }}>
                    {r.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {showCreate && <ReorderRuleModal onClose={() => setShowCreate(false)} onDone={load} />}
    </>
  );
};

// ─── Transfers Tab ────────────────────────────────────────────────────────────
const TransfersTab = () => {
  const [transfers, setTransfers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    api.inventory.listTransfers({ page_size: 50, ordering: '-created_at' })
      .then((d: any) => setTransfers(d?.results || []))
      .catch((e: any) => setError(e?.message || 'Failed to load transfers'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const doApprove = async (id: number | string) => {
    try { await api.inventory.approveTransfer(String(id)); success('Transfer approved'); load(); }
    catch { toastError('Approval failed'); }
  };
  const doCancel = async (id: number | string) => {
    try { await api.inventory.cancelTransfer(String(id)); success('Transfer cancelled'); load(); }
    catch { toastError('Cancellation failed'); }
  };

  const statusClass: Record<string, string> = {
    PENDING:    'badge-processing',
    IN_TRANSIT: 'badge-confirmed',
    COMPLETED:  'badge-delivered',
    CANCELLED:  'badge-cancelled',
  };
  const priorityClass: Record<string, string> = {
    URGENT: 'badge-cancelled',
    HIGH:   'badge-processing',
    LOW:    'badge-confirmed',
  };

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
        <button onClick={() => setShowCreate(true)} className="nx-btn nx-btn-primary">
          <Plus size={14} /> New Transfer
        </button>
      </div>
      {error && (
        <div className="nx-error-banner" style={{ marginBottom: 12 }}>
          <AlertCircle size={16} /><span>{error}</span>
          <button onClick={load} className="nx-pagination-btn" style={{ marginLeft: 'auto' }}>Retry</button>
        </div>
      )}
      <div className="nx-table-card">
        <table className="data-table">
          <thead>
            <tr>
              {['Transfer #', 'From', 'To', 'SKU', 'Qty', 'Status', 'Priority', 'Date', 'Actions'].map(h => <th key={h}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {loading && Array.from({ length: 4 }).map((_, i) => (
              <tr key={`sk-${i}`}><td colSpan={9} style={{ padding: 0 }}>
                <div className="nx-skeleton" style={{ height: 44, margin: '6px 16px' }} />
              </td></tr>
            ))}
            {!loading && !error && transfers.length === 0 && (
              <tr><td colSpan={9} className="nx-table-state">No transfer orders</td></tr>
            )}
            {!loading && transfers.map(t => {
              const sc = statusClass[t.status] || 'badge-pending';
              const canApprove = t.status === 'PENDING';
              const canCancel = ['PENDING', 'IN_TRANSIT'].includes(t.status);
              return (
                <tr key={t.id}>
                  <td style={{ fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--blue-dark)', fontSize: 12 }}>{t.transfer_number || t.id}</td>
                  <td>{t.from_warehouse_name || t.from_warehouse || '—'}</td>
                  <td>{t.to_warehouse_name || t.to_warehouse || '—'}</td>
                  <td style={{ fontFamily: 'var(--mono)', fontSize: 12 }}>{t.sku}</td>
                  <td style={{ fontWeight: 700 }}>{t.quantity}</td>
                  <td><span className={`badge ${sc}`}><span className="badge-dot" />{t.status}</span></td>
                  <td>
                    {t.priority && t.priority !== 'NORMAL' && (
                      <span className={`badge ${priorityClass[t.priority] || 'badge-confirmed'}`}>
                        <span className="badge-dot" />{t.priority}
                      </span>
                    )}
                  </td>
                  <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {t.created_at ? new Date(t.created_at).toLocaleDateString('en-IN') : '—'}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {canApprove && (
                        <button onClick={() => doApprove(t.id)} className="nx-btn"
                          style={{ padding: '4px 10px', fontSize: 11, background: 'var(--blue)', color: '#fff', borderColor: 'var(--blue)' }}>
                          Approve
                        </button>
                      )}
                      {canCancel && (
                        <button onClick={() => doCancel(t.id)} className="nx-btn"
                          style={{ padding: '4px 10px', fontSize: 11, color: 'var(--red-dark)', borderColor: 'var(--red-light)' }}>
                          Cancel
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
      {showCreate && <TransferModal onClose={() => setShowCreate(false)} onDone={load} />}
    </>
  );
};

// ─── Adjustments History Tab ──────────────────────────────────────────────────
const AdjustmentsHistoryTab = () => {
  const [adjs, setAdjs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    // TODO: missing endpoint `inventory.listAdjustments` — falling back to `getTransactions`
    // filtered by MANUAL_* movement types. Add GET /inventory/adjustments/ to expose history.
    api.inventory.getTransactions({ page_size: 100, ordering: '-created_at', movement_type__in: 'MANUAL_ADD,MANUAL_REMOVE,DAMAGED,FOUND,RETURNED,EXPIRED' })
      .then((d: any) => setAdjs(d?.results || []))
      .catch((e: any) => setError(e?.message || 'Failed to load adjustments'))
      .finally(() => setLoading(false));
  }, []);

  const typeClass: Record<string, string> = {
    MANUAL_ADD:    'badge-delivered',
    MANUAL_REMOVE: 'badge-cancelled',
    DAMAGED:       'badge-processing',
    FOUND:         'badge-confirmed',
    RETURNED:      'badge-shipped',
    EXPIRED:       'badge-cancelled',
  };

  return (
    <>
      {error && (
        <div className="nx-error-banner" style={{ marginBottom: 12 }}>
          <AlertCircle size={16} /><span>{error}</span>
        </div>
      )}
      <div className="nx-table-card">
        <table className="data-table">
          <thead>
            <tr>
              {['Date', 'SKU', 'Type', 'Qty', 'Warehouse', 'Notes', 'User'].map(h => <th key={h}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {loading && Array.from({ length: 5 }).map((_, i) => (
              <tr key={`sk-${i}`}><td colSpan={7} style={{ padding: 0 }}>
                <div className="nx-skeleton" style={{ height: 44, margin: '6px 16px' }} />
              </td></tr>
            ))}
            {!loading && !error && adjs.length === 0 && (
              <tr><td colSpan={7} className="nx-table-state">No adjustments recorded</td></tr>
            )}
            {!loading && adjs.map(a => {
              const type = a.adjustment_type || a.movement_type || '';
              const cls = typeClass[type] || 'badge-pending';
              return (
                <tr key={a.id}>
                  <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {a.created_at ? new Date(a.created_at).toLocaleDateString('en-IN') : '—'}
                  </td>
                  <td style={{ fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--purple-dark)', fontSize: 12 }}>{a.sku}</td>
                  <td><span className={`badge ${cls}`}><span className="badge-dot" />{type.replace(/_/g, ' ')}</span></td>
                  <td style={{ fontWeight: 700, color: (a.quantity || 0) > 0 ? 'var(--green-dark)' : 'var(--red-dark)' }}>
                    {(a.quantity || 0) > 0 ? `+${a.quantity}` : a.quantity}
                  </td>
                  <td style={{ color: 'var(--text-secondary)' }}>{a.warehouse_name || a.warehouse || '—'}</td>
                  <td style={{ color: 'var(--text-muted)', fontSize: 12, maxWidth: 200 }}>{a.notes || '—'}</td>
                  <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{a.created_by_name || a.created_by || '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
};

// ─── Reserved Tab ─────────────────────────────────────────────────────────────
const ReservedTab = () => {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    api.inventory.list({ show_reserved: true, page_size: 100 })
      .then((d: any) => setItems((d?.results || []).filter((b: any) => (b.reserved_quantity || 0) > 0)))
      .catch((e: any) => setError(e?.message || 'Failed to load'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="nx-table-card">
      <table className="data-table">
        <thead>
          <tr>{['SKU', 'Warehouse', 'Reserved', 'Available', 'Reason'].map(h => <th key={h}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {loading && Array.from({ length: 5 }).map((_, i) => (
            <tr key={i}><td colSpan={5}><div className="nx-skeleton" style={{ height: 40, margin: '6px 16px' }} /></td></tr>
          ))}
          {!loading && error && (
            <tr><td colSpan={5} className="nx-table-state"><AlertCircle size={24} style={{ color: 'var(--red)' }} /><div>{error}</div></td></tr>
          )}
          {!loading && !error && items.length === 0 && (
            <tr><td colSpan={5} className="nx-table-state"><Package size={28} style={{ color: 'var(--text-muted)' }} /><div style={{ color: 'var(--text-secondary)' }}>No reserved stock</div></td></tr>
          )}
          {!loading && items.map((b, i) => (
            <tr key={i}>
              <td style={{ fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--purple-dark)', fontSize: 12 }}>{b.sku}</td>
              <td style={{ color: 'var(--text-secondary)' }}>{b.warehouse_name || b.warehouse || '—'}</td>
              <td style={{ fontWeight: 700, color: 'var(--amber)' }}>{b.reserved_quantity || 0}</td>
              <td>{b.available_quantity || 0}</td>
              <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>Open orders</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function Inventory() {
  const [activeTab, setActiveTab] = useState<InvTab>('overview');

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="nx-page-head">
        <div>
          <div className="nx-page-title">Inventory</div>
          <div className="nx-page-sub">Stock balances, ledger, transfers & reorder rules</div>
        </div>
      </div>

      <div className="filter-pills" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`pill ${activeTab === tab.id ? 'active' : ''}`}>
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'overview'     && <OverviewTab />}
      {activeTab === 'ledger'       && <LedgerTab />}
      {activeTab === 'reorder'      && <ReorderTab />}
      {activeTab === 'transfers'    && <TransfersTab />}
      {activeTab === 'adjustments'  && <AdjustmentsHistoryTab />}
      {activeTab === 'reserved'     && <ReservedTab />}

      {/* Unused import quieter */}
      {false && <Loader2 size={0} />}
    </div>
  );
}
