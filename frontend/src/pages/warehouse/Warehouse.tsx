import { useState, useEffect, useCallback } from 'react';
import { Loader2, Plus, RefreshCw, Package, MapPin, ClipboardCheck, Printer, Play, CheckCircle, XCircle, Truck, QrCode } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

type WMSTab = 'overview' | 'picks' | 'zones' | 'counts' | 'packing' | 'receiving';
const TABS = [
  { id: 'overview' as WMSTab,   label: 'Overview' },
  { id: 'picks' as WMSTab,      label: 'Pick Tasks' },
  { id: 'zones' as WMSTab,      label: 'Zones & Bins' },
  { id: 'counts' as WMSTab,     label: 'Cycle Counts' },
  { id: 'packing' as WMSTab,    label: 'Packing Stations' },
  { id: 'receiving' as WMSTab,  label: 'Receiving (GRN)' },
];

const cardStyle = { background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', padding: '20px' };
const th = { padding: '10px 16px', textAlign: 'left' as const, fontSize: '11px', fontWeight: 600, textTransform: 'uppercase' as const, color: 'var(--text-muted)', background: 'var(--cream2)' };
const td = { padding: '11px 16px', fontSize: '13px', borderBottom: '1px solid rgba(0,0,0,0.04)' };
const inp = { width: '100%', padding: '9px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', fontSize: '13px', boxSizing: 'border-box' as const };

// Helper for direct API calls
const post = (url: string, data?: any) => api.post(url, data);
const patch = (url: string, data?: any) => api.patch(url, data);

// ─── Scan Modal ───────────────────────────────────────────────────────────────
function ScanModal({ task, onDone, onClose }: { task: any; onDone: () => void; onClose: () => void }) {
  const [barcode, setBarcode] = useState('');
  const [scanning, setScanning] = useState(false);
  const { success, error: toastError } = useToast();
  const handleScan = async () => {
    if (!barcode.trim()) return;
    setScanning(true);
    try {
      await api.wms.scanPickTask(task.id, { barcode: barcode.trim() });
      success('Item scanned successfully');
      onDone();
      onClose();
    } catch { toastError('Scan failed — check barcode'); }
    finally { setScanning(false); }
  };
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: '24px', width: '420px', maxWidth: '95vw', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Scan Item</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ background: 'var(--cream)', borderRadius: '8px', padding: '12px', fontSize: '13px' }}>
            <div style={{ fontWeight: 700, marginBottom: '4px' }}>{task.task_type} #{task.order_number || task.id}</div>
            {task.sku_name && <div style={{ color: 'var(--text-muted)' }}>Item: {task.sku_name}</div>}
            {task.bin_code && <div style={{ color: 'var(--text-muted)' }}>Location: {task.bin_code}</div>}
            {task.quantity && <div style={{ color: 'var(--text-muted)' }}>Qty: {task.quantity}</div>}
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Barcode / QR Code</label>
            <input autoFocus value={barcode} onChange={e => setBarcode(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleScan(); }}
              style={inp} placeholder="Scan or type barcode..." />
          </div>
          <button onClick={handleScan} disabled={!barcode.trim() || scanning}
            style={{ padding: '10px', background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            {scanning && <Loader2 size={14} className="animate-spin" />}Confirm Scan
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Cycle Count Modal ────────────────────────────────────────────────────────
function CycleCountModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [zones, setZones] = useState<any[]>([]);
  const [form, setForm] = useState({ warehouse: '', zone: '', count_type: 'FULL' });
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();
  useEffect(() => {
    api.wms.getWarehouses().then(d => setWarehouses((d as any).results || [])).catch(() => {});
    api.wms.getZones().then(d => setZones((d as any).results || [])).catch(() => {});
  }, []);
  const handleCreate = async () => {
    setSaving(true);
    try {
      await api.wms.createCycleCount({ 
        warehouse: form.warehouse || undefined, 
        zone: form.zone || undefined,
        count_type: form.count_type,
      });
      success('Cycle count initiated');
      onDone();
      onClose();
    } catch { toastError('Failed to create cycle count'); }
    finally { setSaving(false); }
  };
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: '24px', width: '400px', maxWidth: '95vw', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Initiate Cycle Count</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div><label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Count Type</label>
            <select value={form.count_type} onChange={e => setForm(f => ({ ...f, count_type: e.target.value }))} style={{ ...inp, background: 'var(--bg)' }}>
              <option value="FULL">Full Inventory</option>
              <option value="ZONE">Zone Based</option>
              <option value="SKU">Specific SKU</option>
              <option value="RANDOM">Random Sample</option>
            </select>
          </div>
          <div><label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Warehouse</label>
            <select value={form.warehouse} onChange={e => setForm(f => ({ ...f, warehouse: e.target.value }))} style={{ ...inp, background: 'var(--bg)' }}>
              <option value="">— All Warehouses —</option>
              {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </div>
          <div><label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>Zone</label>
            <select value={form.zone} onChange={e => setForm(f => ({ ...f, zone: e.target.value }))} style={{ ...inp, background: 'var(--bg)' }}>
              <option value="">— All Zones —</option>
              {zones.map(z => <option key={z.id} value={z.id}>{z.name}</option>)}
            </select>
          </div>
          <button onClick={handleCreate} disabled={saving} style={{ padding: '10px', background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}>
            {saving ? 'Creating…' : 'Start Count'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Count Items Modal ────────────────────────────────────────────────────────
function CountItemsModal({ count, onClose, onDone }: { count: any; onClose: () => void; onDone: () => void }) {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();
  const token = localStorage.getItem('nexus_access_token');

  useEffect(() => {
    fetch(`/api/wms/cycle-counts/${count.id}/items/`, {
      headers: { 'Authorization': `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => setItems(data.results || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [count.id, token]);

  const updateCount = (itemId: number, countedQty: number) => {
    setItems(prev => prev.map(item => 
      item.id === itemId ? { ...item, counted_quantity: countedQty } : item
    ));
  };

  const handleSubmit = async () => {
    setSaving(true);
    try {
      await Promise.all(items.map(item => 
        fetch(`/api/wms/cycle-counts/${count.id}/items/${item.id}/`, {
          method: 'PATCH',
          headers: { 
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ counted_quantity: item.counted_quantity })
        })
      ));
      await fetch(`/api/wms/cycle-counts/${count.id}/complete/`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      success('Cycle count completed');
      onDone();
      onClose();
    } catch {
      toastError('Failed to complete count');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: '24px', width: '600px', maxWidth: '95vw', maxHeight: '80vh', overflow: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Cycle Count: {count.count_number || count.id}</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
        </div>
        
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}>
            <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
          </div>
        ) : (
          <>
            <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '20px' }}>
              <thead>
                <tr style={{ background: 'var(--cream2)' }}>
                  <th style={{ ...th, width: '40%' }}>SKU</th>
                  <th style={{ ...th }}>Location</th>
                  <th style={{ ...th }}>Expected</th>
                  <th style={{ ...th }}>Counted</th>
                  <th style={{ ...th }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {items.map(item => {
                  const discrepancy = (item.counted_quantity || 0) - (item.expected_quantity || 0);
                  return (
                    <tr key={item.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                      <td style={{ ...td, fontFamily: 'var(--mono)', fontSize: '12px' }}>{item.sku}</td>
                      <td style={td}>{item.bin_code}</td>
                      <td style={td}>{item.expected_quantity}</td>
                      <td style={td}>
                        <input 
                          type="number" 
                          min="0"
                          value={item.counted_quantity || ''} 
                          onChange={e => updateCount(item.id, Number(e.target.value))}
                          style={{ ...inp, width: '80px' }}
                        />
                      </td>
                      <td style={td}>
                        {discrepancy === 0 ? (
                          <CheckCircle size={16} style={{ color: 'var(--green)' }} />
                        ) : (
                          <span style={{ color: discrepancy > 0 ? 'var(--blue)' : 'var(--red)', fontWeight: 600, fontSize: '12px' }}>
                            {discrepancy > 0 ? `+${discrepancy}` : discrepancy}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <button onClick={handleSubmit} disabled={saving} style={{ width: '100%', padding: '10px', background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}>
              {saving ? 'Saving…' : 'Complete Count'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Overview Tab ─────────────────────────────────────────────────────────────
const OverviewTab = () => {
  const [picks, setPicks] = useState<any[]>([]);
  const [stations, setStations] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [counts, setCounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    Promise.all([
      api.wms.getPickTasks({ status: 'PENDING', ordering: '-pick_priority', page_size: 8 }).catch(() => ({ results: [] })),
      api.wms.getPackingStations().catch(() => ({ results: [] })),
      api.wms.getWarehouses().catch(() => ({ results: [] })),
      api.wms.getCycleCounts({ status: 'IN_PROGRESS', page_size: 5 }).catch(() => ({ results: [] })),
    ]).then(([p, s, w, c]) => {
      setPicks((p as any).results || []);
      setStations((s as any).results || []);
      setWarehouses((w as any).results || []);
      setCounts((c as any).results || []);
    }).finally(() => setLoading(false));
  }, []);
  const activeStations = stations.filter(s => s.is_active).length;
  const pendingPicks = picks.filter(p => p.status === 'PENDING').length;
  const inProgressPicks = picks.filter(p => p.status === 'IN_PROGRESS').length;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Stats Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '14px' }}>
        {[
          { label: 'Pending Picks', value: pendingPicks, color: 'var(--amber)', icon: Package },
          { label: 'In Progress', value: inProgressPicks, color: 'var(--blue)', icon: Play },
          { label: 'Active Stations', value: activeStations, color: 'var(--green)', icon: MapPin },
          { label: 'Warehouses', value: warehouses.length, color: 'var(--purple)', icon: Truck },
        ].map((k, i) => (
          <div key={i} style={{ ...cardStyle, padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: `${k.color}15`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <k.icon size={18} style={{ color: k.color }} />
            </div>
            <div>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px' }}>{k.label}</p>
              <p style={{ fontSize: '24px', fontWeight: 800, color: k.color }}>{k.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Main Content */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
        {/* Active Cycle Counts */}
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid rgba(0,0,0,0.06)', fontWeight: 700, fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ClipboardCheck size={16} />
            Active Cycle Counts
          </div>
          {loading ? <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></div>
            : counts.length === 0 ? <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>No active counts</div>
            : counts.map(c => (
              <div key={c.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '12px' }}>Count #{c.count_number || c.id}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{c.warehouse_name || c.warehouse || 'All warehouses'}</div>
                </div>
                <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)' }}>IN PROGRESS</span>
              </div>
            ))}
        </div>

        {/* Priority Queue */}
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid rgba(0,0,0,0.06)', fontWeight: 700, fontSize: '13px' }}>Priority Queue</div>
          {loading ? <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></div>
            : picks.length === 0 ? <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>No pending tasks</div>
            : picks.slice(0, 5).map(task => (
              <div key={task.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '12px 16px', borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: task.task_type === 'PICK' ? 'rgba(59,130,246,0.1)' : 'rgba(200,64,10,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <span style={{ fontSize: '14px' }}>{task.task_type === 'PICK' ? '📦' : '🗂'}</span>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: '12.5px', fontFamily: 'var(--mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {task.task_type} #{task.order_number || task.id}
                  </div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {task.bin_code ? `Loc: ${task.bin_code}` : ''}{task.operator_name ? ` · ${task.operator_name}` : ' · Unassigned'}
                  </div>
                </div>
                {task.pick_priority === 'HIGH' && (
                  <span style={{ fontSize: '9px', fontWeight: 700, padding: '2px 6px', borderRadius: '3px', background: 'rgba(239,68,68,0.1)', color: 'var(--red)', fontFamily: 'var(--mono)', flexShrink: 0 }}>HIGH</span>
                )}
              </div>
            ))}
        </div>
      </div>

      {/* Warehouses list */}
      {warehouses.length > 0 && (
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid rgba(0,0,0,0.06)', fontWeight: 700, fontSize: '13px' }}>Warehouses</div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{['Warehouse', 'Code', 'City', 'Type', 'Status'].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>
              {warehouses.map(w => (
                <tr key={w.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                  <td style={{ ...td, fontWeight: 700 }}>{w.name}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', color: 'var(--blue)', fontSize: '12px' }}>{w.code}</td>
                  <td style={td}>{w.city || '—'}</td>
                  <td style={td}><span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: 'var(--cream2)', color: 'var(--text-secondary)' }}>{w.warehouse_type || 'STANDARD'}</span></td>
                  <td style={td}><span style={{ fontSize: '11px', fontWeight: 700, color: w.is_active ? 'var(--green)' : 'var(--text-muted)' }}>{w.is_active ? '● Active' : '○ Inactive'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ─── Pick Tasks Tab ───────────────────────────────────────────────────────────
const PicksTab = () => {
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL');
  const [scanTask, setScanTask] = useState<any | null>(null);
  const { success, error: toastError } = useToast();
  const load = useCallback(() => {
    setLoading(true);
    const params: Record<string, any> = { page_size: 50, ordering: '-pick_priority,-created_at' };
    if (filter !== 'ALL') params.status = filter;
    api.wms.getPickTasks(params).then(d => setTasks((d as any).results || [])).catch(() => {}).finally(() => setLoading(false));
  }, [filter]);
  useEffect(load, [load]);

  const handlePrint = async (id: string) => {
    try { 
      await api.wms.printLabel(id); 
      success('Label sent to printer'); 
    } catch { 
      toastError('Print failed'); 
    }
  };

  const assignTask = async (id: string, userId?: string) => {
    try {
      await patch(`/wms/pick-tasks/${id}/`, { assigned_to: userId });
      success('Task assigned');
      load();
    } catch {
      toastError('Failed to assign');
    }
  };

  const statusCfg: Record<string, { bg: string; color: string }> = {
    PENDING: { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' },
    IN_PROGRESS: { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
    COMPLETED: { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' },
    CANCELLED: { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' },
  };

  const priorityCfg: Record<string, { bg: string; color: string }> = {
    URGENT: { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' },
    HIGH: { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' },
    NORMAL: { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
    LOW: { bg: 'rgba(107,114,128,0.1)', color: 'var(--text-muted)' },
  };

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
        <div style={{ display: 'flex', gap: '4px', background: 'var(--card-bg)', borderRadius: '10px', padding: '4px', boxShadow: 'var(--shadow)' }}>
          {['ALL', 'PENDING', 'IN_PROGRESS', 'COMPLETED'].map(f => (
            <button key={f} onClick={() => setFilter(f)} style={{ padding: '7px 14px', borderRadius: '7px', border: 'none', fontSize: '12px', fontWeight: 600, cursor: 'pointer', background: filter === f ? 'var(--purple)' : 'transparent', color: filter === f ? '#fff' : 'var(--text-secondary)' }}>{f.replace('_', ' ')}</button>
          ))}
        </div>
        <button onClick={load} style={{ padding: '8px 14px', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <RefreshCw size={13} /> Refresh
        </button>
      </div>
      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>{['Task #', 'Order', 'Type', 'SKU', 'Qty', 'Bin', 'Operator', 'Status', 'Priority', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {loading && <tr><td colSpan={10} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>}
            {!loading && tasks.length === 0 && <tr><td colSpan={10} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>No pick tasks</td></tr>}
            {!loading && tasks.map(t => {
              const sc = statusCfg[t.status] || statusCfg.PENDING;
              const pc = priorityCfg[t.pick_priority] || priorityCfg.NORMAL;
              return (
                <tr key={t.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--blue)', fontSize: '12px' }}>{t.id}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontSize: '12px' }}>{t.order_number || '—'}</td>
                  <td style={td}><span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '4px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)' }}>{t.task_type}</span></td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontSize: '11px' }}>{t.sku || t.sku_name || '—'}</td>
                  <td style={{ ...td, fontWeight: 700 }}>{t.quantity || 1}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontSize: '12px' }}>{t.bin_code || '—'}</td>
                  <td style={td}>{t.operator_name || '—'}</td>
                  <td style={td}><span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: sc.bg, color: sc.color }}>{t.status}</span></td>
                  <td style={td}>
                    {t.pick_priority && t.pick_priority !== 'NORMAL' && (
                      <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: pc.bg, color: pc.color }}>{t.pick_priority}</span>
                    )}
                  </td>
                  <td style={td}>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      {t.status === 'PENDING' && <button onClick={() => setScanTask(t)} style={{ padding: '5px 10px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)', border: '1px solid rgba(59,130,246,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}><QrCode size={12} style={{ display: 'inline', marginRight: '4px' }} />Scan</button>}
                      <button onClick={() => handlePrint(t.id)} style={{ padding: '5px 10px', background: 'var(--cream2)', border: '1px solid var(--cream3)', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}><Printer size={12} /></button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {scanTask && <ScanModal task={scanTask} onDone={load} onClose={() => setScanTask(null)} />}
    </>
  );
};

// ─── Zones & Bins Tab ─────────────────────────────────────────────────────────
const ZonesTab = () => {
  const [zones, setZones] = useState<any[]>([]);
  const [bins, setBins] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [selectedZone, setSelectedZone] = useState<any | null>(null);
  const [selectedWarehouse, setSelectedWarehouse] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => { 
    api.wms.getWarehouses().then(d => setWarehouses((d as any).results || [])).catch(() => {});
    loadZones(); 
  }, []);

  const loadZones = () => {
    setLoading(true);
    const params: any = {};
    if (selectedWarehouse) params.warehouse = selectedWarehouse;
    api.wms.getZones(params).then(d => setZones((d as any).results || [])).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => {
    if (selectedZone) {
      api.wms.getBins({ zone: selectedZone.id }).then(d => setBins((d as any).results || [])).catch(() => {});
    }
  }, [selectedZone]);

  const binStatusColors: Record<string, { bg: string; color: string }> = {
    EMPTY: { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' },
    IN_USE: { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
    RESERVED: { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' },
    BLOCKED: { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' },
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <select 
          value={selectedWarehouse} 
          onChange={e => { setSelectedWarehouse(e.target.value); setSelectedZone(null); }}
          style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', background: 'var(--bg)' }}
        >
          <option value="">All Warehouses</option>
          {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        <button onClick={loadZones} style={{ padding: '8px 14px', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '40% 1fr', gap: '16px' }}>
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid rgba(0,0,0,0.06)', fontWeight: 700, fontSize: '13px' }}>Zones ({zones.length})</div>
          {loading ? <div style={{ display: 'flex', justifyContent: 'center', padding: '32px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></div>
            : zones.map(z => (
              <button type="button" key={z.id} onClick={() => setSelectedZone(z)} style={{ padding: '14px 16px', borderBottom: '1px solid rgba(0,0,0,0.04)', cursor: 'pointer', width: '100%', textAlign: 'left', border: 'none', borderLeft: `3px solid ${selectedZone?.id === z.id ? 'var(--purple)' : 'transparent'}`, background: selectedZone?.id === z.id ? 'rgba(200,64,10,0.05)' : 'transparent' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, fontSize: '13px' }}>{z.name}</span>
                  <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '4px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)' }}>{z.zone_type || 'STORAGE'}</span>
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {z.bin_count || 0} bins · {z.utilization_pct || 0}% utilized
                </div>
              </button>
            ))}
        </div>
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid rgba(0,0,0,0.06)', fontWeight: 700, fontSize: '13px' }}>
            {selectedZone ? `Bins in ${selectedZone.name} (${bins.length})` : 'Select a zone to view bins'}
          </div>
          {!selectedZone ? <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>Click a zone to view its bins</div> : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '8px', padding: '16px', maxHeight: '500px', overflowY: 'auto' }}>
              {bins.map(b => {
                const status = binStatusColors[b.status] || binStatusColors.EMPTY;
                return (
                  <div key={b.id} style={{ background: 'var(--cream)', borderRadius: '8px', padding: '10px 12px', border: '1px solid var(--card-border)' }}>
                    <div style={{ fontFamily: 'var(--mono)', fontWeight: 700, fontSize: '12px', color: 'var(--purple)', marginBottom: '4px' }}>{b.bin_code}</div>
                    <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: status.bg, color: status.color }}>{b.status}</span>
                    {b.sku && <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.sku}</div>}
                  </div>
                );
              })}
              {bins.length === 0 && <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '32px', color: 'var(--text-muted)', fontSize: '13px' }}>No bins in this zone</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ─── Cycle Counts Tab ─────────────────────────────────────────────────────────
const CountsTab = () => {
  const [counts, setCounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [activeCount, setActiveCount] = useState<any | null>(null);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.wms.getCycleCounts({ ordering: '-created_at', page_size: 50 }).then(d => setCounts((d as any).results || [])).catch(() => {}).finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);

  const cancelCount = async (id: number) => {
    try {
      await patch(`/wms/cycle-counts/${id}/`, { status: 'CANCELLED' });
      success('Cycle count cancelled');
      load();
    } catch {
      toastError('Failed to cancel');
    }
  };

  const statusCfg: Record<string, { bg: string; color: string }> = {
    PENDING: { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' },
    IN_PROGRESS: { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
    COMPLETED: { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' },
    CANCELLED: { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' },
  };
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
        <button onClick={() => setShowCreate(true)} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 16px', background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
          <Plus size={14} /> Initiate Count
        </button>
      </div>
      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>{['Count #', 'Warehouse', 'Zone', 'Type', 'Status', 'Items', 'Discrepancies', 'Started', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {loading && <tr><td colSpan={9} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>}
            {!loading && counts.length === 0 && <tr><td colSpan={9} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>No cycle counts</td></tr>}
            {!loading && counts.map(c => {
              const sc = statusCfg[c.status] || statusCfg.PENDING;
              return (
                <tr key={c.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--blue)', fontSize: '12px' }}>{c.count_number || c.id}</td>
                  <td style={td}>{c.warehouse_name || 'All'}</td>
                  <td style={td}>{c.zone_name || '—'}</td>
                  <td style={td}><span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: 'var(--cream2)', color: 'var(--text-secondary)' }}>{c.count_type || 'FULL'}</span></td>
                  <td style={td}><span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: sc.bg, color: sc.color }}>{c.status}</span></td>
                  <td style={td}>{c.items_count || 0}</td>
                  <td style={{ ...td, fontWeight: 700, color: (c.discrepancy_count || 0) > 0 ? 'var(--red)' : 'var(--text-muted)' }}>{c.discrepancy_count || 0}</td>
                  <td style={{ ...td, fontSize: '12px', color: 'var(--text-muted)' }}>{c.created_at ? new Date(c.created_at).toLocaleDateString('en-IN') : '—'}</td>
                  <td style={td}>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      {c.status === 'IN_PROGRESS' && (
                        <button onClick={() => setActiveCount(c)} style={{ padding: '4px 8px', borderRadius: '4px', border: 'none', background: 'var(--grad-sun-veggie)', color: '#fff', fontSize: '10px', cursor: 'pointer' }}>Count</button>
                      )}
                      {['PENDING', 'IN_PROGRESS'].includes(c.status) && (
                        <button onClick={() => cancelCount(c.id)} style={{ padding: '4px 8px', borderRadius: '4px', border: '1px solid var(--red)', background: 'transparent', color: 'var(--red)', fontSize: '10px', cursor: 'pointer' }}>Cancel</button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {showCreate && <CycleCountModal onClose={() => setShowCreate(false)} onDone={load} />}
      {activeCount && <CountItemsModal count={activeCount} onClose={() => setActiveCount(null)} onDone={load} />}
    </>
  );
};

// ─── Receiving (GRN) Tab ──────────────────────────────────────────────────────
const ReceivingTab = () => {
  const [grns, setGrns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.wms.getPutawayTasks({ page_size: 50, ordering: '-created_at' })
      .then(d => setGrns((d as any).results || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const handleMarkReceived = async (id: string) => {
    setMarkingId(id);
    try {
      await patch(`/wms/putaway-tasks/${id}/`, { status: 'RECEIVED' });
      success('Marked as received');
      load();
    } catch { toastError('Failed to mark received'); }
    finally { setMarkingId(null); }
  };

  const statusCfg: Record<string, { bg: string; color: string }> = {
    PENDING:   { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' },
    RECEIVED:  { bg: 'rgba(34,197,94,0.1)',  color: 'var(--green)' },
    PUTAWAY:   { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
    COMPLETED: { bg: 'rgba(34,197,94,0.1)',  color: 'var(--green)' },
    CANCELLED: { bg: 'rgba(239,68,68,0.1)',  color: 'var(--red)' },
  };

  return (
    <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {['Task #', 'PO / Ref', 'Vendor', 'Expected Items', 'Status', 'Warehouse', 'Scheduled', 'Action'].map(h => (
              <th key={h} style={th}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading && (
            <tr>
              <td colSpan={8} style={{ textAlign: 'center', padding: '48px' }}>
                <Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} />
              </td>
            </tr>
          )}
          {!loading && grns.length === 0 && (
            <tr>
              <td colSpan={8} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)', fontSize: '13px' }}>
                No pending receipts
              </td>
            </tr>
          )}
          {!loading && grns.map(g => {
            const sc = statusCfg[g.status] || statusCfg.PENDING;
            const canReceive = ['PENDING', 'PUTAWAY'].includes(g.status);
            return (
              <tr key={g.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--blue)', fontSize: '12px' }}>
                  {g.task_number || g.id}
                </td>
                <td style={{ ...td, fontFamily: 'var(--mono)', fontSize: '12px' }}>{g.po_number || g.reference_number || '—'}</td>
                <td style={td}>{g.vendor_name || g.supplier_name || '—'}</td>
                <td style={td}>{g.expected_items ?? g.item_count ?? '—'}</td>
                <td style={td}>
                  <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: sc.bg, color: sc.color }}>
                    {g.status || 'PENDING'}
                  </span>
                </td>
                <td style={td}>{g.warehouse_name || '—'}</td>
                <td style={{ ...td, fontSize: '12px', color: 'var(--text-muted)' }}>
                  {g.scheduled_date || g.created_at
                    ? new Date(g.scheduled_date || g.created_at).toLocaleDateString('en-IN')
                    : '—'}
                </td>
                <td style={td}>
                  {canReceive && (
                    <button
                      onClick={() => handleMarkReceived(String(g.id))}
                      disabled={markingId === String(g.id)}
                      style={{
                        padding: '5px 12px', background: 'rgba(34,197,94,0.1)', color: 'var(--green)',
                        border: '1px solid rgba(34,197,94,0.25)', borderRadius: '6px',
                        fontSize: '11px', fontWeight: 600, cursor: 'pointer',
                        display: 'flex', alignItems: 'center', gap: '4px',
                      }}
                    >
                      {markingId === String(g.id)
                        ? <Loader2 size={11} className="animate-spin" />
                        : <CheckCircle size={11} />}
                      Receive
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

// ─── Packing Stations Tab ─────────────────────────────────────────────────────
const PackingTab = () => {
  const [stations, setStations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [operators, setOperators] = useState<any[]>([]);
  const { success, error: toastError } = useToast();

  useEffect(() => { 
    api.wms.getPackingStations().then(d => setStations((d as any).results || [])).catch(() => {}).finally(() => setLoading(false));
    // Load operators for assignment
    api.users.list({ role: 'WAREHOUSE_OPERATOR', is_active: true }).then(d => setOperators((d as any).results || [])).catch(() => {});
  }, []);

  const assignOperator = async (stationId: string, userId: string) => {
    try {
      await patch(`/wms/packing-stations/${stationId}/`, { current_operator: userId || null });
      success('Operator assigned');
      api.wms.getPackingStations().then(d => setStations((d as any).results || []));
    } catch {
      toastError('Failed to assign operator');
    }
  };

  const toggleActive = async (stationId: string, current: boolean) => {
    try {
      await patch(`/wms/packing-stations/${stationId}/`, { is_active: !current });
      success(`Station ${current ? 'deactivated' : 'activated'}`);
      api.wms.getPackingStations().then(d => setStations((d as any).results || []));
    } catch {
      toastError('Failed to update station');
    }
  };

  return (
    loading ? <div style={{ display: 'flex', justifyContent: 'center', padding: '60px' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} /></div>
    : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '14px' }}>
        {stations.length === 0 && <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>No packing stations configured</div>}
        {stations.map(s => (
          <div key={s.id} style={{ ...cardStyle, borderTop: `3px solid ${s.is_active ? 'var(--green)' : 'var(--cream3)'}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '15px' }}>{s.station_code || s.name}</div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{s.warehouse_name || s.warehouse || '—'}</div>
              </div>
              <button 
                onClick={() => toggleActive(s.id, s.is_active)}
                style={{ fontSize: '10px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: s.is_active ? 'rgba(34,197,94,0.1)' : 'var(--cream2)', color: s.is_active ? 'var(--green)' : 'var(--text-muted)', border: 'none', cursor: 'pointer' }}
              >
                ● {s.is_active ? 'Active' : 'Inactive'}
              </button>
            </div>
            
            <div style={{ marginBottom: '12px' }}>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Operator</label>
              <select 
                value={s.current_operator || ''} 
                onChange={e => assignOperator(s.id, e.target.value)}
                disabled={!s.is_active}
                style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid var(--card-border)', fontSize: '12px', background: 'var(--bg)' }}
              >
                <option value="">— Unassigned —</option>
                {operators.map(o => <option key={o.id} value={o.id}>{o.first_name} {o.last_name}</option>)}
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <div style={{ background: 'var(--cream)', borderRadius: '6px', padding: '8px 12px' }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Queue</div>
                <div style={{ fontSize: '16px', fontWeight: 700 }}>{s.queue_count || 0}</div>
              </div>
              <div style={{ background: 'var(--cream)', borderRadius: '6px', padding: '8px 12px' }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Packed Today</div>
                <div style={{ fontSize: '16px', fontWeight: 700 }}>{s.packed_today || 0}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
  );
};

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function Warehouse() {
  const [activeTab, setActiveTab] = useState<WMSTab>('overview');
  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="nx-page-head">
        <div>
          <div className="nx-page-title">Warehouse</div>
          <div className="nx-page-sub">Pick, pack, count, and receive operations</div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: '4px', background: 'var(--bg-secondary)', borderRadius: '10px', padding: '4px', width: 'fit-content', boxShadow: 'var(--shadow)' }}>
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{ padding: '9px 18px', borderRadius: '8px', border: 'none', fontSize: '13px', fontWeight: 600, cursor: 'pointer', background: activeTab === tab.id ? 'var(--purple)' : 'transparent', color: activeTab === tab.id ? '#fff' : 'var(--text-secondary)' }}>{tab.label}</button>
        ))}
      </div>
      {activeTab === 'overview'   && <OverviewTab />}
      {activeTab === 'picks'      && <PicksTab />}
      {activeTab === 'zones'      && <ZonesTab />}
      {activeTab === 'counts'     && <CountsTab />}
      {activeTab === 'packing'    && <PackingTab />}
      {activeTab === 'receiving'  && <ReceivingTab />}
    </div>
  );
}
