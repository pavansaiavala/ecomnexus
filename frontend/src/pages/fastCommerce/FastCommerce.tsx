import { useState, useEffect, useCallback, useRef, type KeyboardEvent } from 'react';
import {
  RefreshCw, MapPin, Warehouse, Clock, Zap,
  Plus, X, Edit2, Trash2, CheckCircle, Package,
  Calendar, Search,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

// ─── Types ───────────────────────────────────────────────────────

interface DeliveryZone {
  id: string;
  name?: string;
  pincodes?: string[];
  pincode?: string;
  sla_minutes?: number;
  dark_store?: string;
  dark_store_name?: string;
  cutoff_time?: string;
  is_active?: boolean;
  orders_today?: number;
}

interface DarkStore {
  id: string;
  name?: string;
  address?: string;
  city?: string;
  pincode?: string;
  capacity?: number;
  lat?: number;
  lng?: number;
  manager_name?: string;
  manager_phone?: string;
  active_orders?: number;
  status?: 'ACTIVE' | 'PAUSED' | 'OFFLINE';
}

interface DeliverySlot {
  id: string;
  dark_store?: string;
  dark_store_name?: string;
  date?: string;
  start_time?: string;
  end_time?: string;
  max_orders?: number;
  booked_orders?: number;
}

interface DSInventoryItem {
  id: string;
  sku?: string;
  product_name?: string;
  quantity?: number;
  updated_at?: string;
}

type Tab = 'zones' | 'stores' | 'slots' | 'inventory';

// ─── ZoneFormModal ────────────────────────────────────────────────

function ZoneFormModal({
  zone,
  darkStores,
  onClose,
  onSaved,
}: {
  zone: DeliveryZone | null;
  darkStores: DarkStore[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(zone?.name || '');
  const [pincodes, setPincodes] = useState<string[]>(zone?.pincodes || (zone?.pincode ? [zone.pincode] : []));
  const [pincodeInput, setPincodeInput] = useState('');
  const [darkStore, setDarkStore] = useState(zone?.dark_store || '');
  const [sla, setSla] = useState(String(zone?.sla_minutes || ''));
  const [cutoff, setCutoff] = useState(zone?.cutoff_time || '');
  const [isActive, setIsActive] = useState(zone?.is_active ?? true);
  const [saving, setSaving] = useState(false);

  const addPincode = (val: string) => {
    const trimmed = val.trim().replace(/,/g, '');
    if (trimmed && !pincodes.includes(trimmed)) {
      setPincodes(prev => [...prev, trimmed]);
    }
    setPincodeInput('');
  };

  const handlePincodeKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addPincode(pincodeInput);
    }
    if (e.key === 'Backspace' && !pincodeInput && pincodes.length > 0) {
      setPincodes(prev => prev.slice(0, -1));
    }
  };

  const handlePincodeBlur = () => {
    if (pincodeInput.trim()) addPincode(pincodeInput);
  };

  const handleSubmit = async () => {
    if (!name.trim()) { toast.error('Name is required'); return; }
    setSaving(true);
    try {
      const payload: any = {
        name: name.trim(),
        pincodes,
        dark_store: darkStore || undefined,
        sla_minutes: sla ? Number(sla) : undefined,
        cutoff_time: cutoff || undefined,
        is_active: isActive,
      };
      if (zone) {
        await api.fastCommerce.updateZone(zone.id, payload);
        toast.success('Zone updated');
      } else {
        await api.fastCommerce.createZone(payload);
        toast.success('Zone created');
      }
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={modalOverlay}>
      <div role="dialog" aria-modal={true} style={modalBox}>
        <div style={modalHead}>
          <div style={{ fontSize: '15px', fontWeight: 700 }}>{zone ? 'Edit Zone' : 'New Zone'}</div>
          <button onClick={onClose} style={iconBtn}><X size={16} /></button>
        </div>
        <div style={modalBody}>
          <label style={labelStyle}>Name *</label>
          <input style={inputStyle} value={name} onChange={e => setName(e.target.value)} placeholder="Zone name" />

          <label style={labelStyle}>Pincodes (Enter or comma to add)</label>
          <div style={tagContainer}>
            {pincodes.map(p => (
              <span key={p} style={tagStyle}>
                {p}
                <button onClick={() => setPincodes(prev => prev.filter(x => x !== p))} style={tagRemove}><X size={10} /></button>
              </span>
            ))}
            <input
              style={{ border: 'none', outline: 'none', flex: 1, minWidth: '80px', fontSize: '13px', background: 'transparent' }}
              value={pincodeInput}
              onChange={e => setPincodeInput(e.target.value)}
              onKeyDown={handlePincodeKey}
              onBlur={handlePincodeBlur}
              placeholder={pincodes.length === 0 ? 'Type pincode...' : ''}
            />
          </div>

          <label style={labelStyle}>Dark Store</label>
          <select style={inputStyle} value={darkStore} onChange={e => setDarkStore(e.target.value)}>
            <option value="">— Select dark store —</option>
            {darkStores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>

          <label style={labelStyle}>SLA (minutes)</label>
          <input style={inputStyle} type="number" value={sla} onChange={e => setSla(e.target.value)} placeholder="e.g. 30" />

          <label style={labelStyle}>Cutoff Time (HH:MM)</label>
          <input style={inputStyle} type="time" value={cutoff} onChange={e => setCutoff(e.target.value)} />

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '4px' }}>
            <label style={{ ...labelStyle, margin: 0 }}>Active</label>
            <div
              onClick={() => setIsActive(v => !v)}
              style={{
                width: '40px', height: '22px', borderRadius: '11px', cursor: 'pointer',
                background: isActive ? 'var(--green)' : 'var(--border-light)',
                position: 'relative', transition: 'background 0.2s',
              }}
            >
              <div style={{
                position: 'absolute', top: '3px',
                left: isActive ? '20px' : '3px',
                width: '16px', height: '16px', borderRadius: '50%',
                background: 'var(--bg)', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
              }} />
            </div>
          </div>
        </div>
        <div style={modalFoot}>
          <button className="nx-btn" onClick={onClose}>Cancel</button>
          <button className="nx-btn primary" onClick={handleSubmit} disabled={saving}>
            {saving ? 'Saving…' : zone ? 'Update' : 'Create'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── DarkStoreFormModal ───────────────────────────────────────────

function DarkStoreFormModal({
  store,
  onClose,
  onSaved,
}: {
  store: DarkStore | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState({
    name: store?.name || '',
    address: store?.address || '',
    city: store?.city || '',
    pincode: store?.pincode || '',
    capacity: store?.capacity ? String(store.capacity) : '',
    lat: store?.lat ? String(store.lat) : '',
    lng: store?.lng ? String(store.lng) : '',
    manager_name: store?.manager_name || '',
    manager_phone: store?.manager_phone || '',
    status: store?.status || 'ACTIVE',
  });
  const [saving, setSaving] = useState(false);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }));

  const handleSubmit = async () => {
    if (!form.name.trim() || !form.address.trim() || !form.city.trim() || !form.pincode.trim()) {
      toast.error('Name, address, city and pincode are required'); return;
    }
    setSaving(true);
    try {
      const payload: any = {
        name: form.name.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        pincode: form.pincode.trim(),
        capacity: form.capacity ? Number(form.capacity) : undefined,
        lat: form.lat ? Number(form.lat) : undefined,
        lng: form.lng ? Number(form.lng) : undefined,
        manager_name: form.manager_name || undefined,
        manager_phone: form.manager_phone || undefined,
        status: form.status,
      };
      if (store) {
        await api.fastCommerce.updateDarkStore(store.id, payload);
        toast.success('Dark store updated');
      } else {
        await api.fastCommerce.createDarkStore(payload);
        toast.success('Dark store created');
      }
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={modalOverlay}>
      <div role="dialog" aria-modal={true} style={{ ...modalBox, maxWidth: '560px' }}>
        <div style={modalHead}>
          <div style={{ fontSize: '15px', fontWeight: 700 }}>{store ? 'Edit Dark Store' : 'New Dark Store'}</div>
          <button onClick={onClose} style={iconBtn}><X size={16} /></button>
        </div>
        <div style={{ ...modalBody, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          {[
            { label: 'Name *', key: 'name', placeholder: 'Store name' },
            { label: 'City *', key: 'city', placeholder: 'City' },
            { label: 'Address *', key: 'address', placeholder: 'Full address', cols: 2 },
            { label: 'Pincode *', key: 'pincode', placeholder: 'Pincode' },
            { label: 'Capacity', key: 'capacity', placeholder: 'Max orders', type: 'number' },
            { label: 'Geo Lat', key: 'lat', placeholder: 'e.g. 12.9716', type: 'number' },
            { label: 'Geo Lng', key: 'lng', placeholder: 'e.g. 77.5946', type: 'number' },
            { label: 'Manager Name', key: 'manager_name', placeholder: 'Manager' },
            { label: 'Manager Phone', key: 'manager_phone', placeholder: 'Phone' },
          ].map(f => (
            <div key={f.key} style={{ gridColumn: (f as any).cols === 2 ? 'span 2' : undefined }}>
              <label style={labelStyle}>{f.label}</label>
              <input
                style={inputStyle}
                type={(f as any).type || 'text'}
                value={(form as any)[f.key]}
                onChange={set(f.key)}
                placeholder={f.placeholder}
              />
            </div>
          ))}
          <div>
            <label style={labelStyle}>Status</label>
            <select style={inputStyle} value={form.status} onChange={set('status')}>
              <option value="ACTIVE">Active</option>
              <option value="PAUSED">Paused</option>
              <option value="OFFLINE">Offline</option>
            </select>
          </div>
        </div>
        <div style={modalFoot}>
          <button className="nx-btn" onClick={onClose}>Cancel</button>
          <button className="nx-btn primary" onClick={handleSubmit} disabled={saving}>
            {saving ? 'Saving…' : store ? 'Update' : 'Create'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────

export default function FastCommerce() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('zones');
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [darkStores, setDarkStores] = useState<DarkStore[]>([]);
  const [slots, setSlots] = useState<DeliverySlot[]>([]);
  const [dsInventory, setDsInventory] = useState<DSInventoryItem[]>([]);
  const [selectedStore, setSelectedStore] = useState('');
  const [loading, setLoading] = useState(true);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [invLoading, setInvLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Confirm dialog
  const [confirmState, setConfirmState] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);

  // Zone modal
  const [zoneModal, setZoneModal] = useState<{ open: boolean; zone: DeliveryZone | null }>({ open: false, zone: null });

  // Dark store modal
  const [storeModal, setStoreModal] = useState<{ open: boolean; store: DarkStore | null }>({ open: false, store: null });

  // Slots form
  const [slotForm, setSlotForm] = useState({ dark_store: '', days: [] as string[], start_time: '', end_time: '', max_orders: '' });
  const [slotSaving, setSlotSaving] = useState(false);

  // Availability check
  const [availPincode, setAvailPincode] = useState('');
  const [availDate, setAvailDate] = useState('');
  const [availResults, setAvailResults] = useState<any[] | null>(null);
  const [availLoading, setAvailLoading] = useState(false);

  // Inventory inline edit
  const [editingInvId, setEditingInvId] = useState<string | null>(null);
  const [editingQty, setEditingQty] = useState('');
  const invInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [zonesRes, storesRes]: any = await Promise.all([
        api.fastCommerce.listZones(),
        api.fastCommerce.listDarkStores(),
      ]);
      setZones(zonesRes.results || zonesRes || []);
      setDarkStores(storesRes.results || storesRes || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load fast commerce data');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSlots = useCallback(async () => {
    setSlotsLoading(true);
    try {
      const res: any = await api.fastCommerce.listDeliverySlots();
      setSlots(res.results || res || []);
    } catch (err: any) {
      toast.error('Failed to load slots');
    } finally {
      setSlotsLoading(false);
    }
  }, [toast]);

  const loadInventory = useCallback(async (storeId: string) => {
    if (!storeId) return;
    setInvLoading(true);
    try {
      const res: any = await api.fastCommerce.listDarkStoreInventory({ dark_store_id: storeId });
      setDsInventory(res.results || res || []);
    } catch (err: any) {
      toast.error('Failed to load inventory');
    } finally {
      setInvLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (tab === 'slots') loadSlots(); }, [tab, loadSlots]);
  useEffect(() => { if (tab === 'inventory' && selectedStore) loadInventory(selectedStore); }, [tab, selectedStore, loadInventory]);

  const handleDeleteZone = (zone: DeliveryZone) => {
    setConfirmState({
      title: 'Delete Zone',
      message: `Delete zone "${zone.name}"?`,
      onConfirm: async () => {
        setConfirmState(null);
        try {
          await api.fastCommerce.deleteZone(zone.id);
          toast.success('Zone deleted');
          load();
        } catch {
          toast.error('Delete failed');
        }
      },
    });
  };

  const handleCreateSlot = async () => {
    if (!slotForm.dark_store || !slotForm.start_time || !slotForm.end_time) {
      toast.error('Dark store, start time and end time are required'); return;
    }
    setSlotSaving(true);
    try {
      await api.fastCommerce.createSlot({
        dark_store: slotForm.dark_store,
        days_of_week: slotForm.days,
        start_time: slotForm.start_time,
        end_time: slotForm.end_time,
        max_orders: slotForm.max_orders ? Number(slotForm.max_orders) : undefined,
      });
      toast.success('Slot template created');
      setSlotForm({ dark_store: '', days: [], start_time: '', end_time: '', max_orders: '' });
      loadSlots();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create slot');
    } finally {
      setSlotSaving(false);
    }
  };

  const handleCheckAvailability = async () => {
    if (!availPincode || !availDate) { toast.error('Enter pincode and date'); return; }
    setAvailLoading(true);
    try {
      const res: any = await api.fastCommerce.checkAvailability({ pincode: availPincode, date: availDate });
      setAvailResults(res.results || res || []);
    } catch {
      toast.error('Availability check failed');
    } finally {
      setAvailLoading(false);
    }
  };

  const startInvEdit = (item: DSInventoryItem) => {
    setEditingInvId(item.id);
    setEditingQty(String(item.quantity ?? ''));
    setTimeout(() => invInputRef.current?.select(), 50);
  };

  const saveInvEdit = async (item: DSInventoryItem) => {
    setEditingInvId(null);
    const qty = Number(editingQty);
    if (isNaN(qty) || qty === item.quantity) return;
    try {
      await api.fastCommerce.updateDSInventory(item.id, { quantity: qty });
      setDsInventory(prev => prev.map(x => x.id === item.id ? { ...x, quantity: qty } : x));
      toast.success('Quantity updated');
    } catch {
      toast.error('Update failed');
    }
  };

  const toggleDay = (d: string) =>
    setSlotForm(f => ({ ...f, days: f.days.includes(d) ? f.days.filter(x => x !== d) : [...f.days, d] }));

  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  const activeZones = zones.filter(z => z.is_active).length;
  const activeStores = darkStores.filter(s => s.status === 'ACTIVE').length;
  const avgSla = zones.length ? Math.round(zones.reduce((s, z) => s + (z.sla_minutes || 0), 0) / zones.length) : 0;

  return (
    <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>
      <div className="nx-page-head">
        <div>
          <div className="nx-page-title">Fast Commerce</div>
          <div className="nx-page-sub">Quick-commerce delivery zones, dark stores and SLA configuration</div>
        </div>
        <div className="nx-page-actions">
          <button className="nx-btn" onClick={load}><RefreshCw size={13} /> Refresh</button>
        </div>
      </div>

      {/* KPIs */}
      <div className="nx-kpi-grid">
        {[
          { label: 'Delivery Zones', value: zones.length, icon: MapPin, tone: 'purple' },
          { label: 'Active Zones', value: activeZones, icon: Zap, tone: 'green' },
          { label: 'Dark Stores', value: `${activeStores} / ${darkStores.length}`, icon: Warehouse, tone: 'blue' },
          { label: 'Avg SLA', value: `${avgSla} min`, icon: Clock, tone: 'lemon' },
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

      {error && (
        <div style={{ margin: '0 0 16px', padding: '14px 18px', background: 'var(--red-light)', color: 'var(--red-dark)', borderRadius: '10px' }}>
          {error}
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '4px', marginBottom: '20px', borderBottom: '1px solid var(--border-light)', paddingBottom: '0' }}>
        {([
          { key: 'zones', label: 'Delivery Zones', icon: MapPin },
          { key: 'stores', label: 'Dark Stores', icon: Warehouse },
          { key: 'slots', label: 'Slots', icon: Calendar },
          { key: 'inventory', label: 'DS Inventory', icon: Package },
        ] as const).map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            style={{
              display: 'flex', alignItems: 'center', gap: '6px',
              padding: '8px 16px', fontSize: '13px', fontWeight: tab === t.key ? 700 : 500,
              border: 'none', background: 'transparent', cursor: 'pointer',
              borderBottom: tab === t.key ? '2px solid var(--accent)' : '2px solid transparent',
              color: tab === t.key ? 'var(--accent)' : 'var(--text-secondary)',
              marginBottom: '-1px',
            }}
          >
            <t.icon size={13} /> {t.label}
          </button>
        ))}
      </div>

      {/* ── Zones Tab ── */}
      {tab === 'zones' && (
        <div className="nx-card">
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">Delivery Zones</div>
              <div className="nx-card-sub">Pincode-to-dark-store routing</div>
            </div>
            <button className="nx-btn primary" onClick={() => setZoneModal({ open: true, zone: null })}>
              <Plus size={13} /> New Zone
            </button>
          </div>
          <div className="nx-card-body p0">
            {loading ? (
              <div style={{ padding: '20px' }}>
                {[0, 1, 2].map(i => <div key={i} className="nx-skeleton" style={{ height: '42px', borderRadius: '8px', marginBottom: '8px' }} />)}
              </div>
            ) : zones.length === 0 ? (
              <div style={{ padding: '36px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                <MapPin size={28} style={{ opacity: 0.3, margin: '0 auto 8px' }} />
                <div style={{ fontSize: '13px' }}>No delivery zones configured</div>
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-light)' }}>
                    {['Zone', 'Pincodes', 'Store', 'SLA', 'Cutoff', 'Status', ''].map(h => (
                      <th key={h} style={thStyle}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {zones.map(z => (
                    <tr key={z.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                      <td style={tdStyle}>{z.name || '—'}</td>
                      <td style={{ ...tdStyle, fontSize: '11px', fontFamily: 'var(--mono)', maxWidth: '160px' }}>
                        {(z.pincodes || (z.pincode ? [z.pincode] : [])).join(', ') || '—'}
                      </td>
                      <td style={{ ...tdStyle, fontSize: '12px', color: 'var(--text-secondary)' }}>{z.dark_store_name || '—'}</td>
                      <td style={tdStyle}>
                        <span style={{ padding: '2px 8px', borderRadius: '12px', background: 'var(--lemon-light)', color: 'var(--lemon-dark)', fontWeight: 700, fontSize: '11px' }}>
                          {z.sla_minutes || 0}m
                        </span>
                      </td>
                      <td style={{ ...tdStyle, fontFamily: 'var(--mono)', fontSize: '12px' }}>{z.cutoff_time || '—'}</td>
                      <td style={tdStyle}>
                        <span style={{ padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 700, background: z.is_active ? 'var(--green-light)' : 'var(--bg-tertiary)', color: z.is_active ? 'var(--green-dark)' : 'var(--text-muted)' }}>
                          {z.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td style={{ ...tdStyle, textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                          <button style={rowBtn} onClick={() => setZoneModal({ open: true, zone: z })} title="Edit"><Edit2 size={13} /></button>
                          <button style={{ ...rowBtn, color: 'var(--red)' }} onClick={() => handleDeleteZone(z)} title="Delete"><Trash2 size={13} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ── Dark Stores Tab ── */}
      {tab === 'stores' && (
        <div className="nx-card">
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">Dark Stores</div>
              <div className="nx-card-sub">Micro-fulfillment centers</div>
            </div>
            <button className="nx-btn primary" onClick={() => setStoreModal({ open: true, store: null })}>
              <Plus size={13} /> New Dark Store
            </button>
          </div>
          <div className="nx-card-body p0">
            {loading ? (
              <div style={{ padding: '20px' }}>
                {[0, 1, 2].map(i => <div key={i} className="nx-skeleton" style={{ height: '52px', borderRadius: '10px', marginBottom: '8px' }} />)}
              </div>
            ) : darkStores.length === 0 ? (
              <div style={{ padding: '36px 24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>No dark stores yet</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-light)' }}>
                    {['Name', 'City', 'Pincode', 'Capacity', 'Manager', 'Status', ''].map(h => (
                      <th key={h} style={thStyle}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {darkStores.map(s => {
                    const tone = s.status === 'ACTIVE' ? 'green' : s.status === 'PAUSED' ? 'lemon' : 'red';
                    return (
                      <tr key={s.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                        <td style={{ ...tdStyle, fontWeight: 600 }}>{s.name || '—'}</td>
                        <td style={tdStyle}>{s.city || '—'}</td>
                        <td style={{ ...tdStyle, fontFamily: 'var(--mono)', fontSize: '12px' }}>{s.pincode || '—'}</td>
                        <td style={tdStyle}>{s.capacity ?? '—'}</td>
                        <td style={{ ...tdStyle, fontSize: '12px', color: 'var(--text-secondary)' }}>{s.manager_name || '—'}</td>
                        <td style={tdStyle}>
                          <span style={{ padding: '2px 8px', borderRadius: '12px', fontSize: '10px', fontWeight: 700, background: `var(--${tone}-light)`, color: `var(--${tone}-dark)` }}>
                            {s.status || 'UNKNOWN'}
                          </span>
                        </td>
                        <td style={{ ...tdStyle, textAlign: 'right' }}>
                          <button style={rowBtn} onClick={() => setStoreModal({ open: true, store: s })} title="Edit"><Edit2 size={13} /></button>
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

      {/* ── Slots Tab ── */}
      {tab === 'slots' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Slot list */}
          <div className="nx-card">
            <div className="nx-card-head">
              <div>
                <div className="nx-card-title">Delivery Slots</div>
                <div className="nx-card-sub">Scheduled delivery windows</div>
              </div>
            </div>
            <div className="nx-card-body p0">
              {slotsLoading ? (
                <div style={{ padding: '20px' }}>
                  {[0, 1, 2].map(i => <div key={i} className="nx-skeleton" style={{ height: '42px', borderRadius: '8px', marginBottom: '8px' }} />)}
                </div>
              ) : slots.length === 0 ? (
                <div style={{ padding: '36px 24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>No slots found</div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-light)' }}>
                      {['Dark Store', 'Date', 'Start', 'End', 'Max Orders', 'Booked', 'Available'].map(h => (
                        <th key={h} style={thStyle}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {slots.map(sl => {
                      const avail = (sl.max_orders || 0) - (sl.booked_orders || 0);
                      return (
                        <tr key={sl.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                          <td style={tdStyle}>{sl.dark_store_name || '—'}</td>
                          <td style={{ ...tdStyle, fontFamily: 'var(--mono)', fontSize: '12px' }}>{sl.date || '—'}</td>
                          <td style={{ ...tdStyle, fontFamily: 'var(--mono)', fontSize: '12px' }}>{sl.start_time || '—'}</td>
                          <td style={{ ...tdStyle, fontFamily: 'var(--mono)', fontSize: '12px' }}>{sl.end_time || '—'}</td>
                          <td style={tdStyle}>{sl.max_orders ?? '—'}</td>
                          <td style={tdStyle}>{sl.booked_orders ?? 0}</td>
                          <td style={tdStyle}>
                            <span style={{ padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 700, background: avail > 0 ? 'var(--green-light)' : 'var(--red-light)', color: avail > 0 ? 'var(--green-dark)' : 'var(--red-dark)' }}>
                              {avail}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Add slot template + availability in 2-col */}
          <div className="nx-grid-2">
            {/* Add slot template */}
            <div className="nx-card">
              <div className="nx-card-head">
                <div className="nx-card-title">Add Slot Template</div>
              </div>
              <div className="nx-card-body">
                <label style={labelStyle}>Dark Store *</label>
                <select style={inputStyle} value={slotForm.dark_store} onChange={e => setSlotForm(f => ({ ...f, dark_store: e.target.value }))}>
                  <option value="">— Select —</option>
                  {darkStores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>

                <label style={{ ...labelStyle, marginTop: '12px' }}>Days of Week</label>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '12px' }}>
                  {DAYS.map(d => (
                    <button
                      key={d}
                      onClick={() => toggleDay(d)}
                      style={{
                        padding: '4px 10px', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
                        border: '1px solid var(--border-light)',
                        background: slotForm.days.includes(d) ? 'var(--accent)' : 'var(--bg-secondary)',
                        color: slotForm.days.includes(d) ? '#fff' : 'var(--text-secondary)',
                      }}
                    >{d}</button>
                  ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={labelStyle}>Start Time *</label>
                    <input style={inputStyle} type="time" value={slotForm.start_time} onChange={e => setSlotForm(f => ({ ...f, start_time: e.target.value }))} />
                  </div>
                  <div>
                    <label style={labelStyle}>End Time *</label>
                    <input style={inputStyle} type="time" value={slotForm.end_time} onChange={e => setSlotForm(f => ({ ...f, end_time: e.target.value }))} />
                  </div>
                </div>

                <label style={{ ...labelStyle, marginTop: '10px' }}>Max Orders</label>
                <input style={inputStyle} type="number" value={slotForm.max_orders} onChange={e => setSlotForm(f => ({ ...f, max_orders: e.target.value }))} placeholder="e.g. 50" />

                <button className="nx-btn primary" style={{ marginTop: '14px', width: '100%' }} onClick={handleCreateSlot} disabled={slotSaving}>
                  <Plus size={13} /> {slotSaving ? 'Creating…' : 'Create Slot Template'}
                </button>
              </div>
            </div>

            {/* Check availability */}
            <div className="nx-card">
              <div className="nx-card-head">
                <div className="nx-card-title">Check Availability</div>
              </div>
              <div className="nx-card-body">
                <label style={labelStyle}>Pincode</label>
                <input style={inputStyle} value={availPincode} onChange={e => setAvailPincode(e.target.value)} placeholder="Enter pincode" />
                <label style={{ ...labelStyle, marginTop: '10px' }}>Date</label>
                <input style={inputStyle} type="date" value={availDate} onChange={e => setAvailDate(e.target.value)} />
                <button className="nx-btn primary" style={{ marginTop: '14px', width: '100%' }} onClick={handleCheckAvailability} disabled={availLoading}>
                  <Search size={13} /> {availLoading ? 'Checking…' : 'Check Availability'}
                </button>

                {availResults !== null && (
                  <div style={{ marginTop: '16px' }}>
                    {availResults.length === 0 ? (
                      <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', padding: '16px 0' }}>No available slots found</div>
                    ) : (
                      availResults.map((r: any, i: number) => (
                        <div key={i} style={{ padding: '10px 12px', background: 'var(--bg-secondary)', borderRadius: '8px', marginBottom: '8px' }}>
                          <div style={{ fontSize: '13px', fontWeight: 600 }}>{r.start_time} – {r.end_time}</div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{r.dark_store_name} · {r.available ?? r.available_slots ?? '?'} slots available</div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── DS Inventory Tab ── */}
      {tab === 'inventory' && (
        <div className="nx-card">
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">Dark Store Inventory</div>
              <div className="nx-card-sub">Stock levels per micro-fulfillment center</div>
            </div>
            <select
              style={{ ...inputStyle, width: 'auto', minWidth: '200px' }}
              value={selectedStore}
              onChange={e => setSelectedStore(e.target.value)}
            >
              <option value="">— Select dark store —</option>
              {darkStores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="nx-card-body p0">
            {!selectedStore ? (
              <div style={{ padding: '36px 24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                <Warehouse size={28} style={{ opacity: 0.3, margin: '0 auto 8px' }} />
                <div>Select a dark store to view inventory</div>
              </div>
            ) : invLoading ? (
              <div style={{ padding: '20px' }}>
                {[0, 1, 2, 3].map(i => <div key={i} className="nx-skeleton" style={{ height: '42px', borderRadius: '8px', marginBottom: '8px' }} />)}
              </div>
            ) : dsInventory.length === 0 ? (
              <div style={{ padding: '36px 24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>No inventory records found</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-light)' }}>
                    {['SKU', 'Product Name', 'Quantity', 'Last Updated'].map(h => (
                      <th key={h} style={thStyle}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dsInventory.map(item => (
                    <tr key={item.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                      <td style={{ ...tdStyle, fontFamily: 'var(--mono)', fontSize: '12px' }}>{item.sku || '—'}</td>
                      <td style={{ ...tdStyle, fontWeight: 500 }}>{item.product_name || '—'}</td>
                      <td style={tdStyle}>
                        {editingInvId === item.id ? (
                          <input
                            ref={invInputRef}
                            type="number"
                            value={editingQty}
                            onChange={e => setEditingQty(e.target.value)}
                            onBlur={() => saveInvEdit(item)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') saveInvEdit(item);
                              if (e.key === 'Escape') setEditingInvId(null);
                            }}
                            style={{ width: '80px', padding: '4px 8px', fontSize: '13px', border: '1px solid var(--accent)', borderRadius: '6px', outline: 'none' }}
                          />
                        ) : (
                          <span
                            onClick={() => startInvEdit(item)}
                            style={{ cursor: 'pointer', padding: '4px 8px', borderRadius: '6px', background: 'var(--bg-secondary)', fontSize: '13px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                            title="Click to edit"
                          >
                            {item.quantity ?? '—'}
                            <Edit2 size={10} style={{ opacity: 0.4 }} />
                          </span>
                        )}
                      </td>
                      <td style={{ ...tdStyle, fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--mono)' }}>
                        {item.updated_at ? new Date(item.updated_at).toLocaleString('en-IN') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      {zoneModal.open && (
        <ZoneFormModal
          zone={zoneModal.zone}
          darkStores={darkStores}
          onClose={() => setZoneModal({ open: false, zone: null })}
          onSaved={load}
        />
      )}
      {storeModal.open && (
        <DarkStoreFormModal
          store={storeModal.store}
          onClose={() => setStoreModal({ open: false, store: null })}
          onSaved={load}
        />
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
    </div>
  );
}

// ─── Shared Styles ────────────────────────────────────────────────

const modalOverlay: React.CSSProperties = {
  position: 'fixed', inset: 0, zIndex: 1000,
  background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
};
const modalBox: React.CSSProperties = {
  background: 'var(--bg)', borderRadius: '14px', boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
  width: '100%', maxWidth: '480px', margin: '16px', display: 'flex', flexDirection: 'column',
};
const modalHead: React.CSSProperties = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
  padding: '18px 20px 14px', borderBottom: '1px solid var(--border-light)',
};
const modalBody: React.CSSProperties = { padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '60vh', overflowY: 'auto' };
const modalFoot: React.CSSProperties = { padding: '14px 20px', borderTop: '1px solid var(--border-light)', display: 'flex', justifyContent: 'flex-end', gap: '10px' };
const labelStyle: React.CSSProperties = { fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px', display: 'block' };
const inputStyle: React.CSSProperties = { width: '100%', padding: '8px 12px', fontSize: '13px', border: '1px solid var(--border-light)', borderRadius: '8px', outline: 'none', background: 'var(--bg-secondary)', color: 'var(--text-primary)', boxSizing: 'border-box' };
const tagContainer: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center', padding: '6px 10px', border: '1px solid var(--border-light)', borderRadius: '8px', background: 'var(--bg-secondary)', minHeight: '40px' };
const tagStyle: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '2px 8px', background: 'var(--accent-light, #e8f0fe)', color: 'var(--accent)', borderRadius: '12px', fontSize: '12px', fontWeight: 600 };
const tagRemove: React.CSSProperties = { border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', color: 'inherit', opacity: 0.7 };
const iconBtn: React.CSSProperties = { border: 'none', background: 'transparent', cursor: 'pointer', padding: '4px', display: 'flex', alignItems: 'center', color: 'var(--text-muted)', borderRadius: '6px' };
const thStyle: React.CSSProperties = { padding: '10px 14px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' };
const tdStyle: React.CSSProperties = { padding: '12px 14px', fontSize: '13px' };
const rowBtn: React.CSSProperties = { border: 'none', background: 'transparent', cursor: 'pointer', padding: '4px 6px', borderRadius: '6px', display: 'flex', alignItems: 'center', color: 'var(--text-secondary)' };
