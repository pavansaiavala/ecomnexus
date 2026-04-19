import { useState, useEffect, useCallback } from 'react';
import { Loader2, Plus, RefreshCw, Search, ArrowRight, Package, AlertCircle, CheckCircle } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../contexts/ToastContext';
import DemandForecast from '../components/inventory/DemandForecast';

type InvTab = 'overview' | 'ledger' | 'reorder' | 'transfers' | 'adjustments';
const TABS = [
  { id: 'overview' as InvTab,     label: 'Stock' },
  { id: 'ledger' as InvTab,       label: 'Ledger' },
  { id: 'reorder' as InvTab,      label: 'Reorder Rules' },
  { id: 'transfers' as InvTab,    label: 'Transfers' },
  { id: 'adjustments' as InvTab,  label: 'Adjustments History' },
];

const cardStyle = { background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)' };
const th = { padding: '10px 16px', textAlign: 'left' as const, fontSize: '11px', fontWeight: 600, textTransform: 'uppercase' as const, color: 'var(--text-muted)', background: 'var(--cream2)' };
const td = { padding: '11px 16px', fontSize: '13px', borderBottom: '1px solid rgba(0,0,0,0.04)' };
const inp = { width: '100%', padding: '9px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', fontSize: '13px', boxSizing: 'border-box' as const };

// Helper for direct API calls
const post = (url: string, data?: any) => api.post(url, data);
const patch = (url: string, data?: any) => api.patch(url, data);

// ─── Stock Adjustment Modal ────────────────────────────────────────────────────
function AdjustmentModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ sku: '', warehouse: '', adjustment_type: 'MANUAL_ADD', quantity: '', notes: '' });
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  useEffect(() => {
    api.wms.getWarehouses().then(d => setWarehouses((d as any).results || [])).catch(() => {});
  }, []);

  const setF = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));
  const handleSubmit = async () => {
    if (!form.sku.trim() || !form.quantity) { toastError('SKU and quantity are required'); return; }
    setSaving(true);
    try {
      await api.inventory.createAdjustment({ 
        sku: form.sku, 
        warehouse: form.warehouse, 
        adjustment_type: form.adjustment_type, 
        quantity: Number(form.quantity), 
        notes: form.notes 
      });
      success('Stock adjustment recorded');
      onDone();
      onClose();
    } catch { toastError('Adjustment failed'); }
    finally { setSaving(false); }
  };
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: '#fff', borderRadius: 'var(--radius)', padding: '24px', width: '440px', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Stock Adjustment</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>SKU *</label>
            <input value={form.sku} onChange={e => setF('sku', e.target.value)} style={inp} placeholder="PROD-001-RED" />
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Warehouse</label>
            <select value={form.warehouse} onChange={e => setF('warehouse', e.target.value)} style={{ ...inp, background: '#fff' }}>
              <option value="">— Select Warehouse —</option>
              {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Type</label>
            <select value={form.adjustment_type} onChange={e => setF('adjustment_type', e.target.value)} style={{ ...inp, background: '#fff' }}>
              {[
                { value: 'MANUAL_ADD', label: 'Manual Add (+)' },
                { value: 'MANUAL_REMOVE', label: 'Manual Remove (-)' },
                { value: 'DAMAGED', label: 'Damaged (-)' },
                { value: 'FOUND', label: 'Found (+)' },
                { value: 'RETURNED', label: 'Returned (+)' },
                { value: 'EXPIRED', label: 'Expired (-)' },
              ].map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Quantity *</label>
            <input type="number" min="1" value={form.quantity} onChange={e => setF('quantity', e.target.value)} style={inp} />
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Notes</label>
            <textarea value={form.notes} onChange={e => setF('notes', e.target.value)} rows={2} style={{ ...inp, resize: 'none' }} />
          </div>
          <button onClick={handleSubmit} disabled={saving} style={{ padding: '10px', background: 'var(--orange)', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}>
            {saving ? 'Saving…' : 'Record Adjustment'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Transfer Order Modal ─────────────────────────────────────────────────────
function TransferModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ 
    from_warehouse: '', 
    to_warehouse: '', 
    sku: '', 
    quantity: '', 
    notes: '',
    priority: 'NORMAL'
  });
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  useEffect(() => {
    api.wms.getWarehouses().then(d => setWarehouses((d as any).results || [])).catch(() => {});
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
      await post('/transfer-orders/', { 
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
      <div style={{ background: '#fff', borderRadius: 'var(--radius)', padding: '24px', width: '480px', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Create Transfer Order</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>From Warehouse *</label>
              <select value={form.from_warehouse} onChange={e => setF('from_warehouse', e.target.value)} style={{ ...inp, background: '#fff' }}>
                <option value="">— Select —</option>
                {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>To Warehouse *</label>
              <select value={form.to_warehouse} onChange={e => setF('to_warehouse', e.target.value)} style={{ ...inp, background: '#fff' }}>
                <option value="">— Select —</option>
                {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>SKU *</label>
            <input value={form.sku} onChange={e => setF('sku', e.target.value)} style={inp} placeholder="PROD-001-RED" />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Quantity *</label>
              <input type="number" min="1" value={form.quantity} onChange={e => setF('quantity', e.target.value)} style={inp} />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Priority</label>
              <select value={form.priority} onChange={e => setF('priority', e.target.value)} style={{ ...inp, background: '#fff' }}>
                <option value="LOW">Low</option>
                <option value="NORMAL">Normal</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Notes</label>
            <textarea value={form.notes} onChange={e => setF('notes', e.target.value)} rows={2} style={{ ...inp, resize: 'none' }} />
          </div>
          <button onClick={handleSubmit} disabled={saving} style={{ padding: '10px', background: 'var(--orange)', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}>
            {saving ? 'Creating…' : 'Create Transfer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Reorder Rule Modal ───────────────────────────────────────────────────────
function ReorderRuleModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ 
    sku: '', 
    reorder_point: '', 
    reorder_quantity: '', 
    lead_time_days: '',
    supplier: '',
    is_active: true
  });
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
      <div style={{ background: '#fff', borderRadius: 'var(--radius)', padding: '24px', width: '440px', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Create Reorder Rule</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>SKU *</label>
            <input value={form.sku} onChange={e => setF('sku', e.target.value)} style={inp} placeholder="PROD-001-RED" />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Reorder Point *</label>
              <input type="number" min="0" value={form.reorder_point} onChange={e => setF('reorder_point', e.target.value)} style={inp} placeholder="10" />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Reorder Qty *</label>
              <input type="number" min="1" value={form.reorder_quantity} onChange={e => setF('reorder_quantity', e.target.value)} style={inp} placeholder="100" />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Lead Time (days)</label>
              <input type="number" min="0" value={form.lead_time_days} onChange={e => setF('lead_time_days', e.target.value)} style={inp} placeholder="7" />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Supplier</label>
              <input value={form.supplier} onChange={e => setF('supplier', e.target.value)} style={inp} placeholder="Supplier name" />
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 0' }}>
            <input type="checkbox" checked={form.is_active} onChange={e => setF('is_active', e.target.checked)} id="is_active" />
            <label htmlFor="is_active" style={{ fontSize: '13px', cursor: 'pointer' }}>Active</label>
          </div>
          <button onClick={handleSubmit} disabled={saving} style={{ padding: '10px', background: 'var(--orange)', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}>
            {saving ? 'Saving…' : 'Create Rule'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Overview ─────────────────────────────────────────────────────────────────
const OverviewTab = () => {
  const [buckets, setBuckets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdj, setShowAdj] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);
  
  const load = useCallback(() => {
    setLoading(true);
    const params: Record<string, unknown> = { page_size: 100 };
    if (debouncedQuery) params.search = debouncedQuery;
    api.inventory.getStockBuckets(params).then(d => setBuckets((d as any).results || [])).catch(() => {}).finally(() => setLoading(false));
  }, [debouncedQuery]);
  useEffect(load, [load]);
  const active = buckets.filter(b => (b.available_quantity || 0) > 0).length;
  const low = buckets.filter(b => { const q = b.available_quantity || 0; return q > 0 && q < 10; }).length;
  const out = buckets.filter(b => (b.available_quantity || 0) === 0).length;
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '14px', marginBottom: '16px' }}>
        {[
          { label: 'Total SKUs', value: buckets.length, color: 'var(--blue)', icon: Package },
          { label: 'In Stock', value: active, color: 'var(--green)', icon: CheckCircle },
          { label: 'Low Stock', value: low, color: 'var(--amber)', icon: AlertCircle },
          { label: 'Out of Stock', value: out, color: 'var(--red)', icon: AlertCircle },
        ].map((k, i) => (
          <div key={i} style={{ ...cardStyle, padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: `${k.color}15`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <k.icon size={18} style={{ color: k.color }} />
            </div>
            <div>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px' }}>{k.label}</p>
              <p style={{ fontSize: '22px', fontWeight: 800, color: k.color }}>{k.value}</p>
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <div style={{ position: 'relative', width: '280px' }}>
          <Search size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input 
            value={searchQuery} 
            onChange={e => setSearchQuery(e.target.value)} 
            placeholder="Search SKU, warehouse..." 
            style={{ width: '100%', padding: '9px 12px 9px 34px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', background: '#fff', boxSizing: 'border-box' }} 
          />
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button onClick={() => setShowTransfer(true)} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 16px', background: 'var(--blue)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
            <ArrowRight size={14} /> Transfer
          </button>
          <button onClick={() => setShowAdj(true)} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 16px', background: 'var(--orange)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
            <Plus size={14} /> Adjust Stock
          </button>
        </div>
      </div>
      <div style={{ ...cardStyle, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>{['SKU', 'Warehouse', 'Available', 'Reserved', 'In Transit', 'Total', 'Status'].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {loading && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} /></td></tr>}
            {!loading && buckets.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>No inventory data</td></tr>}
            {!loading && buckets.map(b => {
              const avail = b.available_quantity || 0;
              const cellBg = avail === 0 ? 'rgba(239,68,68,0.06)' : avail < 10 ? 'rgba(245,158,11,0.06)' : 'transparent';
              const cellColor = avail === 0 ? 'var(--red)' : avail < 10 ? 'var(--amber)' : 'var(--text-primary)';
              const statusLabel = avail === 0 ? 'Out of Stock' : avail < 10 ? 'Low Stock' : 'In Stock';
              const statusColor = avail === 0 ? { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' } : avail < 10 ? { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' } : { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' };
              return (
                <tr key={b.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--orange)' }}>{b.sku}</td>
                  <td style={{ ...td, color: 'var(--text-secondary)' }}>{b.warehouse_name || b.warehouse || '—'}</td>
                  <td style={{ ...td, fontWeight: 700, color: cellColor, background: cellBg }}>{avail}</td>
                  <td style={td}>{b.reserved_quantity || 0}</td>
                  <td style={td}>{b.in_transit_quantity || 0}</td>
                  <td style={{ ...td, fontWeight: 600 }}>{(avail + (b.reserved_quantity || 0) + (b.in_transit_quantity || 0))}</td>
                  <td style={td}><span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: statusColor.bg, color: statusColor.color }}>{statusLabel}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {showAdj && <AdjustmentModal onClose={() => setShowAdj(false)} onDone={load} />}
      {showTransfer && <TransferModal onClose={() => setShowTransfer(false)} onDone={load} />}
    </>
  );
};

// ─── Ledger ───────────────────────────────────────────────────────────────────
const LedgerTab = () => {
  const [entries, setEntries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { api.inventory.getStockLedger({ page_size: 50, ordering: '-created_at' }).then(d => setEntries((d as any).results || [])).catch(() => {}).finally(() => setLoading(false)); }, []);
  const movColors: Record<string, { bg: string; color: string }> = {
    INBOUND_PO: { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
    OUTBOUND_ORDER: { bg: 'rgba(255,107,53,0.1)', color: 'var(--orange)' },
    RETURN: { bg: 'rgba(20,184,166,0.1)', color: 'var(--teal)' },
    MANUAL_ADD: { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' },
    MANUAL_REMOVE: { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' },
    DAMAGED: { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' },
    FOUND: { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
    EXPIRED: { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' },
    TRANSFER_IN: { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' },
    TRANSFER_OUT: { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' },
  };
  return (
    <div style={{ ...cardStyle, overflow: 'hidden' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr>{['Date', 'SKU', 'Warehouse', 'Movement', 'Qty', 'Reference', 'Notes'].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
        <tbody>
          {loading && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--orange)' }} /></td></tr>}
          {!loading && entries.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>No ledger entries</td></tr>}
          {!loading && entries.map(e => {
            const mc = movColors[e.movement_type] || { bg: 'var(--cream2)', color: 'var(--text-muted)' };
            return (
              <tr key={e.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                <td style={{ ...td, fontSize: '12px', color: 'var(--text-muted)' }}>{e.created_at ? new Date(e.created_at).toLocaleDateString('en-IN') : '—'}</td>
                <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--orange)', fontSize: '12px' }}>{e.sku}</td>
                <td style={{ ...td, color: 'var(--text-secondary)' }}>{e.warehouse_name || e.warehouse || '—'}</td>
                <td style={td}><span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', background: mc.bg, color: mc.color }}>{e.movement_type}</span></td>
                <td style={{ ...td, fontWeight: 700, color: (e.quantity || 0) > 0 ? 'var(--green)' : 'var(--red)' }}>{(e.quantity || 0) > 0 ? `+${e.quantity}` : e.quantity}</td>
                <td style={{ ...td, fontFamily: 'var(--mono)', fontSize: '11.5px', color: 'var(--blue)' }}>{e.reference || '—'}</td>
                <td style={{ ...td, color: 'var(--text-muted)', fontSize: '12px' }}>{e.notes || '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

// ─── Reorder Rules ────────────────────────────────────────────────────────────
const ReorderTab = () => {
  const [rules, setRules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const { success } = useToast();
  
  const load = useCallback(() => {
    setLoading(true);
    api.inventory.getReorderRules({ page_size: 100 }).then(d => setRules((d as any).results || [])).catch(() => {}).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleActive = async (id: number, current: boolean) => {
    try {
      await patch(`/reorder-rules/${id}/`, { is_active: !current });
      success(`Rule ${current ? 'deactivated' : 'activated'}`);
      load();
    } catch {}
  };

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
        <button onClick={() => setShowCreate(true)} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 16px', background: 'var(--orange)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
          <Plus size={14} /> Add Rule
        </button>
      </div>
      <div style={{ ...cardStyle, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>{['SKU', 'Reorder Point', 'Reorder Qty', 'Lead Time', 'Supplier', 'Active', 'AI Forecast', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {loading && <tr><td colSpan={8} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--orange)' }} /></td></tr>}
            {!loading && rules.length === 0 && <tr><td colSpan={8} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>No reorder rules configured</td></tr>}
            {!loading && rules.map(r => (
              <tr key={r.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--orange)', fontSize: '12px' }}>{r.sku}</td>
                <td style={{ ...td, fontWeight: 600 }}>{r.reorder_point}</td>
                <td style={td}>{r.reorder_quantity}</td>
                <td style={td}>{r.lead_time_days ? `${r.lead_time_days} days` : '—'}</td>
                <td style={{ ...td, fontSize: '12px' }}>{r.supplier || '—'}</td>
                <td style={td}>
                  <button
                    onClick={() => toggleActive(r.id, r.is_active)}
                    style={{ fontSize: '11px', fontWeight: 700, color: r.is_active ? 'var(--green)' : 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}
                  >
                    {r.is_active ? '● Active' : '○ Inactive'}
                  </button>
                </td>
                <td style={{ ...td, verticalAlign: 'middle' }}>
                  <DemandForecast sku={r.sku} />
                </td>
                <td style={td}>
                  <button
                    onClick={() => toggleActive(r.id, r.is_active)}
                    style={{ padding: '4px 10px', borderRadius: '6px', border: '1px solid var(--cream3)', background: '#fff', fontSize: '11px', cursor: 'pointer' }}
                  >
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

// ─── Transfer Orders ──────────────────────────────────────────────────────────
const TransfersTab = () => {
  const [transfers, setTransfers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const { success, error: toastError } = useToast();
  
  const load = useCallback(() => {
    setLoading(true);
    api.inventory.getTransferOrders({ page_size: 50, ordering: '-created_at' })
      .then(d => setTransfers((d as any).results || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const updateStatus = async (id: number, status: string) => {
    try {
      await patch(`/transfer-orders/${id}/`, { status });
      success(`Transfer ${status.toLowerCase()}`);
      load();
    } catch {
      toastError('Failed to update status');
    }
  };

  const statusCfg: Record<string, { bg: string; color: string }> = {
    PENDING: { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' },
    IN_TRANSIT: { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
    COMPLETED: { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' },
    CANCELLED: { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' },
  };
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
        <button onClick={() => setShowCreate(true)} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 16px', background: 'var(--orange)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
          <Plus size={14} /> New Transfer
        </button>
      </div>
      <div style={{ ...cardStyle, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>{['Transfer #', 'From', 'To', 'SKU', 'Qty', 'Status', 'Priority', 'Date', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {loading && <tr><td colSpan={9} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--orange)' }} /></td></tr>}
            {!loading && transfers.length === 0 && <tr><td colSpan={9} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>No transfer orders</td></tr>}
            {!loading && transfers.map(t => {
              const sc = statusCfg[t.status] || statusCfg.PENDING;
              const canTransit = t.status === 'PENDING';
              const canComplete = t.status === 'IN_TRANSIT';
              const canCancel = ['PENDING', 'IN_TRANSIT'].includes(t.status);
              return (
                <tr key={t.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--blue)', fontSize: '12px' }}>{t.transfer_number || t.id}</td>
                  <td style={td}>{t.from_warehouse_name || t.from_warehouse || '—'}</td>
                  <td style={td}>{t.to_warehouse_name || t.to_warehouse || '—'}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontSize: '12px' }}>{t.sku}</td>
                  <td style={{ ...td, fontWeight: 700 }}>{t.quantity}</td>
                  <td style={td}><span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: sc.bg, color: sc.color }}>{t.status}</span></td>
                  <td style={td}>
                    {t.priority && t.priority !== 'NORMAL' && (
                      <span style={{ 
                        fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px',
                        background: t.priority === 'URGENT' ? 'rgba(239,68,68,0.1)' : t.priority === 'HIGH' ? 'rgba(245,158,11,0.1)' : 'rgba(59,130,246,0.1)',
                        color: t.priority === 'URGENT' ? 'var(--red)' : t.priority === 'HIGH' ? 'var(--amber)' : 'var(--blue)'
                      }}>
                        {t.priority}
                      </span>
                    )}
                  </td>
                  <td style={{ ...td, fontSize: '12px', color: 'var(--text-muted)' }}>{t.created_at ? new Date(t.created_at).toLocaleDateString('en-IN') : '—'}</td>
                  <td style={td}>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      {canTransit && (
                        <button onClick={() => updateStatus(t.id, 'IN_TRANSIT')} style={{ padding: '4px 8px', borderRadius: '4px', border: 'none', background: 'var(--blue)', color: '#fff', fontSize: '10px', cursor: 'pointer' }}>Ship</button>
                      )}
                      {canComplete && (
                        <button onClick={() => updateStatus(t.id, 'COMPLETED')} style={{ padding: '4px 8px', borderRadius: '4px', border: 'none', background: 'var(--green)', color: '#fff', fontSize: '10px', cursor: 'pointer' }}>Receive</button>
                      )}
                      {canCancel && (
                        <button onClick={() => updateStatus(t.id, 'CANCELLED')} style={{ padding: '4px 8px', borderRadius: '4px', border: '1px solid var(--red)', background: 'transparent', color: 'var(--red)', fontSize: '10px', cursor: 'pointer' }}>Cancel</button>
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

// ─── Adjustments History ──────────────────────────────────────────────────────
const AdjustmentsHistoryTab = () => {
  const [adjs, setAdjs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api.inventory.getAdjustments({ page_size: 100, ordering: '-created_at' })
      .then(d => setAdjs((d as any).results || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);
  const typeCfg: Record<string, { bg: string; color: string }> = {
    MANUAL_ADD:    { bg: 'rgba(34,197,94,0.1)',   color: 'var(--green)' },
    MANUAL_REMOVE: { bg: 'rgba(239,68,68,0.1)',   color: 'var(--red)' },
    DAMAGED:       { bg: 'rgba(245,158,11,0.1)',  color: 'var(--amber)' },
    FOUND:         { bg: 'rgba(59,130,246,0.1)',  color: 'var(--blue)' },
    RETURNED:      { bg: 'rgba(20,184,166,0.1)',  color: 'var(--teal)' },
    EXPIRED:       { bg: 'rgba(239,68,68,0.1)',   color: 'var(--red)' },
  };
  return (
    <div style={{ ...cardStyle, overflow: 'hidden' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr>{['Date', 'SKU', 'Type', 'Qty', 'Warehouse', 'Notes', 'User'].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
        <tbody>
          {loading && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--orange)' }} /></td></tr>}
          {!loading && adjs.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>No adjustments recorded</td></tr>}
          {!loading && adjs.map(a => {
            const tc = typeCfg[a.adjustment_type] || { bg: 'var(--cream2)', color: 'var(--text-muted)' };
            return (
              <tr key={a.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                <td style={{ ...td, fontSize: '12px', color: 'var(--text-muted)' }}>{a.created_at ? new Date(a.created_at).toLocaleDateString('en-IN') : '—'}</td>
                <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--orange)', fontSize: '12px' }}>{a.sku}</td>
                <td style={td}><span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', background: tc.bg, color: tc.color }}>{(a.adjustment_type || '').replace(/_/g, ' ')}</span></td>
                <td style={{ ...td, fontWeight: 700, color: (a.quantity || 0) > 0 ? 'var(--green)' : 'var(--red)' }}>{(a.quantity || 0) > 0 ? `+${a.quantity}` : a.quantity}</td>
                <td style={{ ...td, color: 'var(--text-secondary)' }}>{a.warehouse_name || a.warehouse || '—'}</td>
                <td style={{ ...td, color: 'var(--text-muted)', fontSize: '12px', maxWidth: '200px' }}>{a.notes || '—'}</td>
                <td style={{ ...td, fontSize: '12px', color: 'var(--text-muted)' }}>{a.created_by_name || a.created_by || '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function Inventory() {
  const [activeTab, setActiveTab] = useState<InvTab>('overview');
  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', gap: '4px', background: 'var(--card-bg)', borderRadius: '10px', padding: '4px', width: 'fit-content', boxShadow: 'var(--shadow)' }}>
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{ padding: '9px 18px', borderRadius: '8px', border: 'none', fontSize: '13px', fontWeight: 600, cursor: 'pointer', background: activeTab === tab.id ? 'var(--orange)' : 'transparent', color: activeTab === tab.id ? '#fff' : 'var(--text-secondary)' }}>{tab.label}</button>
        ))}
      </div>
      {activeTab === 'overview'     && <OverviewTab />}
      {activeTab === 'ledger'       && <LedgerTab />}
      {activeTab === 'reorder'      && <ReorderTab />}
      {activeTab === 'transfers'    && <TransfersTab />}
      {activeTab === 'adjustments'  && <AdjustmentsHistoryTab />}
    </div>
  );
}
