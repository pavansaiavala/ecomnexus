import { useState, useEffect, useCallback } from 'react';
import { Loader2, RefreshCw, Plus, Search, Settings, Trash2, Edit2, Globe } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import ONDCIntegration from '../../integrations/ONDCIntegration';
import MarketplaceSyncPanel from './MarketplaceSyncPanel';

type MktTab = 'health' | 'sku_mapping' | 'pnl' | 'pricing_rules' | 'ondc' | 'sync';
const TABS = [
  { id: 'health' as MktTab, label: 'Channel Health' },
  { id: 'sku_mapping' as MktTab, label: 'SKU Mapping' },
  { id: 'pnl' as MktTab, label: 'P&L by Channel' },
  { id: 'pricing_rules' as MktTab, label: 'Pricing Rules' },
  { id: 'ondc' as MktTab, label: 'ONDC' },
  { id: 'sync' as MktTab, label: 'Sync' },
];

const cardStyle = {
  background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', padding: '20px',
};
const th = {
  padding: '11px 16px', textAlign: 'left' as const, fontSize: '11px',
  fontWeight: 600, textTransform: 'uppercase' as const, color: 'var(--text-muted)',
  background: 'var(--cream2)',
};
const td = { padding: '12px 16px', fontSize: '13px', borderBottom: '1px solid rgba(0,0,0,0.04)' };
const btnPrimary = {
  padding: '8px 14px', background: 'var(--accent)', color: '#fff', border: 'none',
  borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '6px',
};
const inp = {
  width: '100%', padding: '10px 12px', borderRadius: '8px',
  border: '1px solid var(--card-border)', fontSize: '13px', boxSizing: 'border-box' as const,
};
const label12 = { fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' } as const;

// ─── Modal ─────────────────────────────────────────────────────────────────────
function Modal({ title, onClose, children, width = '460px' }: { title: string; onClose: () => void; children: React.ReactNode; width?: string }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: '24px', width, maxWidth: '90vw', boxShadow: '0 20px 60px rgba(0,0,0,0.2)', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>{title}</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)', lineHeight: 1 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ─── P14-A: Sync Config Panel ──────────────────────────────────────────────────
interface SyncConfig {
  inventory_sync_enabled: boolean;
  sync_frequency: number;
  buffer_stock_pct: number;
  out_of_stock_action: 'PAUSE_LISTING' | 'SET_ZERO' | 'KEEP_LAST';
}

function SyncConfigPanel({ channel, onClose }: { channel: any; onClose: () => void }) {
  const channelKey: string = channel.channel_name || channel.platform || String(channel.id);
  const [config, setConfig] = useState<SyncConfig>({
    inventory_sync_enabled: true,
    sync_frequency: 60,
    buffer_stock_pct: 0,
    out_of_stock_action: 'PAUSE_LISTING',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  useEffect(() => {
    api.marketplace.getSyncConfig(channelKey)
      .then((d: any) => setConfig(prev => ({ ...prev, ...d })))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [channelKey]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.marketplace.updateSyncConfig(channelKey, config);
      success('Sync config saved');
      onClose();
    } catch {
      toastError('Failed to save sync config');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Sync Config — ${channelKey}`} onClose={onClose}>
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '32px' }}>
          <Loader2 size={20} className="animate-spin" style={{ color: 'var(--accent)' }} />
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Inventory Sync Enabled */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <label style={{ fontSize: '13px', fontWeight: 600 }}>Inventory Sync Enabled</label>
            <label style={{ position: 'relative', display: 'inline-block', width: '42px', height: '24px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.inventory_sync_enabled}
                onChange={e => setConfig(c => ({ ...c, inventory_sync_enabled: e.target.checked }))}
                style={{ opacity: 0, width: 0, height: 0 }}
              />
              <span style={{
                position: 'absolute', inset: 0, borderRadius: '24px', background: config.inventory_sync_enabled ? 'var(--accent)' : '#ccc',
                transition: 'background 0.2s',
              }} />
              <span style={{
                position: 'absolute', top: '3px', left: config.inventory_sync_enabled ? '21px' : '3px',
                width: '18px', height: '18px', borderRadius: '50%', background: 'var(--bg)',
                transition: 'left 0.2s',
              }} />
            </label>
          </div>

          {/* Sync Frequency */}
          <div>
            <label style={label12}>Sync Frequency</label>
            <select
              value={config.sync_frequency}
              onChange={e => setConfig(c => ({ ...c, sync_frequency: Number(e.target.value) }))}
              style={inp}
            >
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
              <option value={60}>1 hour</option>
              <option value={240}>4 hours</option>
            </select>
          </div>

          {/* Buffer Stock % */}
          <div>
            <label style={label12}>Buffer Stock %</label>
            <input
              type="number"
              min={0}
              max={50}
              value={config.buffer_stock_pct}
              onChange={e => setConfig(c => ({ ...c, buffer_stock_pct: Math.min(50, Math.max(0, Number(e.target.value))) }))}
              style={inp}
            />
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>0–50% reserved buffer before reporting out-of-stock</p>
          </div>

          {/* Out of Stock Action */}
          <div>
            <label style={label12}>Out of Stock Action</label>
            <select
              value={config.out_of_stock_action}
              onChange={e => setConfig(c => ({ ...c, out_of_stock_action: e.target.value as SyncConfig['out_of_stock_action'] }))}
              style={inp}
            >
              <option value="PAUSE_LISTING">Pause Listing</option>
              <option value="SET_ZERO">Set Quantity to Zero</option>
              <option value="KEEP_LAST">Keep Last Known Quantity</option>
            </select>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
            <button onClick={onClose} style={{ padding: '10px 16px', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
              Cancel
            </button>
            <button onClick={handleSave} disabled={saving} style={{ ...btnPrimary, opacity: saving ? 0.6 : 1 }}>
              {saving ? <Loader2 size={13} className="animate-spin" /> : null}
              {saving ? 'Saving...' : 'Save Config'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ─── Channel Health ────────────────────────────────────────────────────────────
const ChannelHealthTab = () => {
  const [channels, setChannels] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [configChannel, setConfigChannel] = useState<any | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    api.marketplace.getChannelHealth()
      .then(d => setChannels((d as any).results || []))
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0' }}>
      <Loader2 size={24} className="animate-spin" style={{ color: 'var(--accent)' }} />
    </div>
  );

  if (error) return (
    <div style={{ ...cardStyle, textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
      <p style={{ marginBottom: '12px' }}>Failed to load channel health data</p>
      <button onClick={load} style={{ ...btnPrimary, margin: '0 auto' }}><RefreshCw size={13} /> Retry</button>
    </div>
  );

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
        <button onClick={load} style={{ padding: '8px 14px', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <RefreshCw size={13} /> Refresh
        </button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '14px' }}>
        {channels.map(ch => {
          const statusColor = ch.status === 'HEALTHY' ? 'var(--green)' : ch.status === 'DEGRADED' ? 'var(--amber)' : 'var(--red)';
          const borderColor = ch.status === 'HEALTHY' ? 'rgba(34,197,94,0.25)' : ch.status === 'DEGRADED' ? 'rgba(245,158,11,0.25)' : 'rgba(239,68,68,0.25)';
          const bgTint = ch.status === 'HEALTHY' ? 'rgba(34,197,94,0.03)' : ch.status === 'DEGRADED' ? 'rgba(245,158,11,0.03)' : 'rgba(239,68,68,0.03)';
          return (
            <div key={ch.id} style={{ background: bgTint, border: `1px solid ${borderColor}`, borderRadius: 'var(--radius)', padding: '18px', boxShadow: 'var(--shadow)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                <div style={{ fontWeight: 700, fontSize: '15px' }}>{ch.channel_name || ch.platform || 'Unknown'}</div>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 700, color: statusColor, padding: '3px 10px', borderRadius: '20px', background: `${statusColor}15` }}>
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: statusColor, display: 'inline-block' }} />
                  {ch.status}
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Last sync</span>
                  <span style={{ fontFamily: 'var(--mono)', fontSize: '11px' }}>
                    {ch.last_synced_at || ch.last_sync
                      ? new Date(ch.last_synced_at || ch.last_sync).toLocaleString('en-IN', { timeStyle: 'short', dateStyle: 'short' })
                      : '—'}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Orders today</span>
                  <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{ch.orders_today ?? ch.orders_synced ?? '—'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Failures</span>
                  <span style={{ fontWeight: 700, color: (ch.failure_count || 0) > 0 ? 'var(--red)' : 'var(--text-primary)' }}>
                    {ch.failure_count ?? 0}
                  </span>
                </div>
              </div>
              {/* P14-A: Config button */}
              <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid rgba(0,0,0,0.06)' }}>
                <button
                  onClick={() => setConfigChannel(ch)}
                  style={{ padding: '6px 12px', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text-secondary)' }}
                >
                  <Settings size={12} /> Config
                </button>
              </div>
            </div>
          );
        })}
        {channels.length === 0 && (
          <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
            No marketplace channels connected yet
          </div>
        )}
      </div>
      {configChannel && (
        <SyncConfigPanel channel={configChannel} onClose={() => setConfigChannel(null)} />
      )}
    </div>
  );
};

// ─── SKU Mapping ───────────────────────────────────────────────────────────────
const SKUMappingTab = () => {
  const [mappings, setMappings] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ internal_sku: '', marketplace_sku: '', channel: '' });
  const [productSearch, setProductSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.marketplace.getSKUMappings()
      .then(d => setMappings((d as any).results || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  // Load products for internal search
  useEffect(() => {
    if (!showModal) return;
    api.products.getProducts({ search: productSearch, page_size: 20 })
      .then(d => setProducts(d.results || []))
      .catch(() => {});
  }, [showModal, productSearch]);

  const handleSave = async () => {
    if (!form.internal_sku || !form.marketplace_sku || !form.channel) return;
    setSaving(true);
    try {
      // POST to create a new mapping
      if (!(api as any).marketplace.createSkuMapping) {
        toastError('Create mapping not available');
        return;
      }
      await (api as any).marketplace.createSkuMapping(form);
      success('SKU mapping added');
      setShowModal(false);
      setForm({ internal_sku: '', marketplace_sku: '', channel: '' });
      load();
    } catch {
      toastError('Failed to add mapping');
    } finally {
      setSaving(false);
    }
  };

  const statusChip = (s: string) => {
    const cfg = s === 'MAPPED' ? { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' }
      : s === 'UNMAPPED' ? { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' }
      : { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' };
    return <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: cfg.bg, color: cfg.color }}>{s}</span>;
  };

  const filtered = mappings.filter(m =>
    !search ||
    (m.master_sku || '').toLowerCase().includes(search.toLowerCase()) ||
    (m.channel_product_name || m.product_name || '').toLowerCase().includes(search.toLowerCase()) ||
    (m.channel || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
        <div style={{ position: 'relative', width: '280px' }}>
          <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text" placeholder="Search SKU, channel..." value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ ...inp, paddingLeft: '32px', width: '280px' }}
          />
        </div>
        <button onClick={() => setShowModal(true)} style={btnPrimary}>
          <Plus size={14} /> Add Mapping
        </button>
      </div>

      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {['Internal SKU', 'Channel', 'Marketplace SKU', 'Status', 'Product Name'].map(h => (
                <th key={h} style={th}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '48px' }}>
                <Loader2 size={20} className="animate-spin" style={{ color: 'var(--accent)' }} />
              </td></tr>
            )}
            {!loading && filtered.length === 0 && (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
                {search ? 'No mappings match your search' : 'No SKU mappings found'}
              </td></tr>
            )}
            {!loading && filtered.map(m => (
              <tr key={m.id}>
                <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--blue)' }}>
                  {m.master_sku || m.internal_sku || '—'}
                </td>
                <td style={td}>
                  <span style={{ fontSize: '11px', padding: '2px 8px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)', borderRadius: '4px', fontWeight: 600 }}>
                    {m.channel}
                  </span>
                </td>
                <td style={{ ...td, fontFamily: 'var(--mono)', fontSize: '12px' }}>
                  {m.channel_sku || m.marketplace_sku || '—'}
                </td>
                <td style={td}>{statusChip(m.status || 'UNMAPPED')}</td>
                <td style={{ ...td, color: 'var(--text-secondary)', fontSize: '12px' }}>
                  {m.channel_product_name || m.product_name || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showModal && (
        <Modal title="Add SKU Mapping" onClose={() => setShowModal(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Internal Product Search</label>
              <div style={{ position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text" placeholder="Search products..." value={productSearch}
                  onChange={e => setProductSearch(e.target.value)}
                  style={{ ...inp, paddingLeft: '30px' }}
                />
              </div>
              {products.length > 0 && (
                <div style={{ marginTop: '6px', border: '1px solid var(--card-border)', borderRadius: '8px', maxHeight: '140px', overflowY: 'auto' }}>
                  {products.map(p => (
                    <div
                      key={p.id}
                      onClick={() => { setForm(f => ({ ...f, internal_sku: p.sku || String(p.id) })); setProductSearch(p.name); setProducts([]); }}
                      style={{ padding: '8px 12px', cursor: 'pointer', fontSize: '13px', borderBottom: '1px solid rgba(0,0,0,0.04)' }}
                      onMouseEnter={e => (e.currentTarget.style.background = 'var(--cream2)')}
                      onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                    >
                      <span style={{ fontWeight: 600 }}>{p.name}</span>
                      {p.sku && <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--mono)', marginLeft: '8px' }}>{p.sku}</span>}
                    </div>
                  ))}
                </div>
              )}
              {form.internal_sku && (
                <div style={{ marginTop: '6px', fontSize: '12px', color: 'var(--green)' }}>
                  Selected SKU: <strong style={{ fontFamily: 'var(--mono)' }}>{form.internal_sku}</strong>
                </div>
              )}
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Marketplace SKU *</label>
              <input
                type="text" placeholder="e.g. B08XYZ1234" value={form.marketplace_sku}
                onChange={e => setForm(f => ({ ...f, marketplace_sku: e.target.value }))}
                style={inp}
              />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Channel *</label>
              <select
                value={form.channel}
                onChange={e => setForm(f => ({ ...f, channel: e.target.value }))}
                style={inp}
              >
                <option value="">Select channel...</option>
                {['Amazon', 'Flipkart', 'Myntra', 'Meesho', 'Nykaa', 'Other'].map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <button
              onClick={handleSave}
              disabled={saving || !form.internal_sku || !form.marketplace_sku || !form.channel}
              style={{ padding: '10px 20px', background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', opacity: (!form.internal_sku || !form.marketplace_sku || !form.channel) ? 0.5 : 1 }}
            >
              {saving ? 'Saving...' : 'Add Mapping'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
};

// ─── P&L by Channel ───────────────────────────────────────────────────────────
const PnlTab = () => {
  const [pnl, setPnl] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().split('T')[0];
  });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().split('T')[0]);

  const load = useCallback(() => {
    setLoading(true);
    api.marketplace.getPnl({ date_from: dateFrom, date_to: dateTo })
      .then(d => setPnl((d as any).results || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [dateFrom, dateTo]);

  useEffect(() => { load(); }, [load]);

  const fmt = (n: any) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

  const totals = pnl.reduce((a, r) => ({
    gmv: a.gmv + (r.gmv || r.revenue || 0),
    fees: a.fees + (r.platform_fees || r.commission || 0),
    ad: a.ad + (r.ad_spend || 0),
    net: a.net + (r.net_revenue || 0),
  }), { gmv: 0, fees: 0, ad: 0, net: 0 });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Date range filter */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>From</label>
          <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
            style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px' }} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>To</label>
          <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
            style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px' }} />
        </div>
        <button onClick={load} style={btnPrimary}><RefreshCw size={13} /> Apply</button>
        {/* Quick presets */}
        <div style={{ display: 'flex', gap: '6px', marginLeft: '4px' }}>
          {[
            { label: 'This Month', fn: () => { const d = new Date(); d.setDate(1); setDateFrom(d.toISOString().split('T')[0]); setDateTo(new Date().toISOString().split('T')[0]); } },
            { label: 'Last 7d', fn: () => { const d = new Date(); d.setDate(d.getDate() - 7); setDateFrom(d.toISOString().split('T')[0]); setDateTo(new Date().toISOString().split('T')[0]); } },
            { label: 'Last 30d', fn: () => { const d = new Date(); d.setDate(d.getDate() - 30); setDateFrom(d.toISOString().split('T')[0]); setDateTo(new Date().toISOString().split('T')[0]); } },
          ].map(p => (
            <button key={p.label} onClick={p.fn} style={{ padding: '6px 10px', background: 'var(--cream2)', border: '1px solid var(--card-border)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', color: 'var(--text-secondary)' }}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px' }}>
        {[
          { label: 'Total GMV', value: fmt(totals.gmv), color: 'var(--blue)' },
          { label: 'Platform Fees', value: fmt(totals.fees), color: 'var(--red)' },
          { label: 'Ad Spend', value: fmt(totals.ad), color: 'var(--amber)' },
          { label: 'Net Revenue', value: fmt(totals.net), color: 'var(--green)' },
        ].map((k, i) => (
          <div key={i} style={cardStyle}>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>{k.label}</p>
            <p style={{ fontSize: '20px', fontWeight: 700, color: k.color }}>{k.value}</p>
          </div>
        ))}
      </div>

      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {['Channel', 'Period', 'GMV', 'Platform Fees', 'Ad Spend', 'Net Revenue'].map(h => (
                <th key={h} style={{ ...th, textAlign: h === 'Channel' || h === 'Period' ? 'left' : 'right' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={6} style={{ textAlign: 'center', padding: '48px' }}>
                <Loader2 size={20} className="animate-spin" style={{ color: 'var(--accent)' }} />
              </td></tr>
            )}
            {!loading && pnl.length === 0 && (
              <tr><td colSpan={6} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
                No P&L data for selected period
              </td></tr>
            )}
            {!loading && pnl.map((r, i) => {
              const netColor = (r.net_revenue || 0) >= 0 ? 'var(--green)' : 'var(--red)';
              return (
                <tr key={i} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                  <td style={{ ...td, fontWeight: 600 }}>{r.channel || r.platform || '—'}</td>
                  <td style={{ ...td, fontSize: '12px', color: 'var(--text-secondary)' }}>{r.period || r.month || '—'}</td>
                  <td style={{ ...td, textAlign: 'right', fontFamily: 'var(--mono)', fontWeight: 600 }}>{fmt(r.gmv || r.revenue)}</td>
                  <td style={{ ...td, textAlign: 'right', fontFamily: 'var(--mono)', color: 'var(--red)' }}>{fmt(r.platform_fees || r.commission)}</td>
                  <td style={{ ...td, textAlign: 'right', fontFamily: 'var(--mono)', color: 'var(--amber)' }}>{fmt(r.ad_spend)}</td>
                  <td style={{ ...td, textAlign: 'right', fontFamily: 'var(--mono)', fontWeight: 700, color: netColor }}>{fmt(r.net_revenue)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ─── P14-B: Pricing Rules Tab ──────────────────────────────────────────────────
const CHANNELS = ['AMAZON', 'SHOPIFY', 'FLIPKART', 'WEBSITE', 'MANUAL'];
const RULE_TYPES = ['MARKUP', 'MARKDOWN', 'FIXED_MARGIN'];
const APPLIES_TO = ['ALL', 'CATEGORY', 'SPECIFIC_SKUS'];

interface PricingRule {
  id: string;
  channel: string;
  rule_type: string;
  value: number;
  applies_to: string;
  category_ids?: string;
  sku_list?: string;
}

interface PricingRuleFormState {
  channel: string;
  rule_type: string;
  value: number | string;
  applies_to: string;
  category_ids: string;
  sku_list: string;
}

function PricingRuleForm({ initial, onSave, onCancel }: {
  initial?: Partial<PricingRuleFormState>;
  onSave: (data: PricingRuleFormState) => Promise<void>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<PricingRuleFormState>({
    channel: '',
    rule_type: 'MARKUP',
    value: '',
    applies_to: 'ALL',
    category_ids: '',
    sku_list: '',
    ...initial,
  });
  const [saving, setSaving] = useState(false);

  const valueLabel = form.rule_type === 'FIXED_MARGIN' ? '%' : form.rule_type === 'MARKUP' ? '%' : form.rule_type === 'MARKDOWN' ? '%' : '%';

  const handleSubmit = async () => {
    setSaving(true);
    try {
      await onSave(form);
    } finally {
      setSaving(false);
    }
  };

  const isValid = form.channel && form.rule_type && form.value !== '' && Number(form.value) >= 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div>
        <label style={label12}>Channel *</label>
        <select value={form.channel} onChange={e => setForm(f => ({ ...f, channel: e.target.value }))} style={inp}>
          <option value="">Select channel...</option>
          {CHANNELS.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div>
        <label style={label12}>Rule Type *</label>
        <select value={form.rule_type} onChange={e => setForm(f => ({ ...f, rule_type: e.target.value }))} style={inp}>
          {RULE_TYPES.map(t => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
        </select>
      </div>

      <div>
        <label style={label12}>Value ({valueLabel}) *</label>
        <input
          type="number"
          min={0}
          value={form.value}
          onChange={e => setForm(f => ({ ...f, value: e.target.value }))}
          placeholder={`Enter ${valueLabel} value`}
          style={inp}
        />
      </div>

      <div>
        <label style={label12}>Applies To *</label>
        <select value={form.applies_to} onChange={e => setForm(f => ({ ...f, applies_to: e.target.value }))} style={inp}>
          {APPLIES_TO.map(a => <option key={a} value={a}>{a.replace('_', ' ')}</option>)}
        </select>
      </div>

      {form.applies_to === 'CATEGORY' && (
        <div>
          <label style={label12}>Category IDs (comma-separated)</label>
          <input
            type="text"
            value={form.category_ids}
            onChange={e => setForm(f => ({ ...f, category_ids: e.target.value }))}
            placeholder="e.g. 12,45,78"
            style={inp}
          />
        </div>
      )}

      {form.applies_to === 'SPECIFIC_SKUS' && (
        <div>
          <label style={label12}>SKU List (one per line)</label>
          <textarea
            value={form.sku_list}
            onChange={e => setForm(f => ({ ...f, sku_list: e.target.value }))}
            placeholder={'SKU001\nSKU002\nSKU003'}
            rows={4}
            style={{ ...inp, resize: 'vertical', fontFamily: 'var(--mono)', fontSize: '12px' }}
          />
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
        <button onClick={onCancel} style={{ padding: '10px 16px', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
          Cancel
        </button>
        <button
          onClick={handleSubmit}
          disabled={saving || !isValid}
          style={{ ...btnPrimary, opacity: (saving || !isValid) ? 0.6 : 1 }}
        >
          {saving ? <Loader2 size={13} className="animate-spin" /> : null}
          {saving ? 'Saving...' : 'Save Rule'}
        </button>
      </div>
    </div>
  );
}

const PricingRulesTab = () => {
  const [rules, setRules] = useState<PricingRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [editRule, setEditRule] = useState<PricingRule | null>(null);
  const [confirmState, setConfirmState] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.marketplace.listPricingRules()
      .then((d: any) => setRules(d.results || d || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (data: PricingRuleFormState) => {
    try {
      await api.marketplace.createPricingRule(data);
      success('Pricing rule created');
      setShowAdd(false);
      load();
    } catch {
      toastError('Failed to create rule');
    }
  };

  const handleUpdate = async (data: PricingRuleFormState) => {
    if (!editRule) return;
    try {
      await api.marketplace.updatePricingRule(editRule.id, data);
      success('Pricing rule updated');
      setEditRule(null);
      load();
    } catch {
      toastError('Failed to update rule');
    }
  };

  const handleDelete = (id: string) => {
    setConfirmState({
      title: 'Delete Pricing Rule',
      message: 'Delete this pricing rule?',
      onConfirm: async () => {
        setConfirmState(null);
        try {
          await api.marketplace.deletePricingRule(id);
          success('Rule deleted');
          load();
        } catch {
          toastError('Failed to delete rule');
        }
      },
    });
  };

  // Group rules by channel
  const grouped = rules.reduce<Record<string, PricingRule[]>>((acc, r) => {
    const key = r.channel || 'UNKNOWN';
    if (!acc[key]) acc[key] = [];
    acc[key].push(r);
    return acc;
  }, {});

  const valueLabel = (type: string) => type === 'FIXED_MARGIN' || type === 'MARKUP' || type === 'MARKDOWN' ? '%' : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={() => { setShowAdd(true); setEditRule(null); }} style={btnPrimary}>
          <Plus size={14} /> Add Rule
        </button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '60px' }}>
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--accent)' }} />
        </div>
      ) : rules.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
          No pricing rules configured yet. Click "Add Rule" to get started.
        </div>
      ) : (
        Object.entries(grouped).map(([channel, channelRules]) => (
          <div key={channel} style={cardStyle}>
            <h4 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '12px', padding: '0 0 10px', borderBottom: '1px solid rgba(0,0,0,0.06)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '11px', padding: '2px 8px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)', borderRadius: '4px', fontWeight: 700 }}>
                {channel}
              </span>
              <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>{channelRules.length} rule{channelRules.length !== 1 ? 's' : ''}</span>
            </h4>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  {['Rule Type', 'Value', 'Applies To', 'Scope', ''].map(h => (
                    <th key={h} style={{ ...th, background: 'transparent' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {channelRules.map(r => (
                  <tr key={r.id}>
                    <td style={td}>
                      <span style={{ fontSize: '11px', padding: '2px 8px', background: 'rgba(245,158,11,0.1)', color: 'var(--amber)', borderRadius: '4px', fontWeight: 700 }}>
                        {r.rule_type}
                      </span>
                    </td>
                    <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700 }}>
                      {r.value}{valueLabel(r.rule_type)}
                    </td>
                    <td style={td}>{r.applies_to}</td>
                    <td style={{ ...td, fontSize: '12px', color: 'var(--text-secondary)', maxWidth: '200px' }}>
                      {r.applies_to === 'CATEGORY' && r.category_ids
                        ? `Categories: ${r.category_ids}`
                        : r.applies_to === 'SPECIFIC_SKUS' && r.sku_list
                        ? `${r.sku_list.split('\n').filter(Boolean).length} SKU(s)`
                        : 'All products'}
                    </td>
                    <td style={{ ...td, textAlign: 'right' }}>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                        <button
                          onClick={() => { setEditRule(r); setShowAdd(false); }}
                          style={{ padding: '5px 8px', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '6px', cursor: 'pointer', color: 'var(--blue)', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px' }}
                        >
                          <Edit2 size={12} /> Edit
                        </button>
                        <button
                          onClick={() => handleDelete(r.id)}
                          style={{ padding: '5px 8px', background: 'rgba(239,68,68,0.07)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '6px', cursor: 'pointer', color: 'var(--red)', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px' }}
                        >
                          <Trash2 size={12} /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))
      )}

      {showAdd && (
        <Modal title="Add Pricing Rule" onClose={() => setShowAdd(false)}>
          <PricingRuleForm onSave={handleCreate} onCancel={() => setShowAdd(false)} />
        </Modal>
      )}

      {editRule && (
        <Modal title="Edit Pricing Rule" onClose={() => setEditRule(null)}>
          <PricingRuleForm
            initial={{
              channel: editRule.channel,
              rule_type: editRule.rule_type,
              value: editRule.value,
              applies_to: editRule.applies_to,
              category_ids: editRule.category_ids || '',
              sku_list: editRule.sku_list || '',
            }}
            onSave={handleUpdate}
            onCancel={() => setEditRule(null)}
          />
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
    </div>
  );
};

// ─── P14-C: ONDC Tab ──────────────────────────────────────────────────────────
const ONDCTab = () => {
  return <ONDCIntegration />;
};

// ─── Main ──────────────────────────────────────────────────────────────────────
export default function Marketplace() {
  const [activeTab, setActiveTab] = useState<MktTab>('health');

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', gap: '4px', background: 'var(--card-bg)', borderRadius: '10px', padding: '4px', width: 'fit-content', boxShadow: 'var(--shadow)', flexWrap: 'wrap' }}>
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{
            padding: '10px 20px', borderRadius: '8px', border: 'none', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
            background: activeTab === tab.id ? 'var(--accent)' : 'transparent',
            color: activeTab === tab.id ? '#fff' : 'var(--text-secondary)',
            display: 'flex', alignItems: 'center', gap: '6px',
          }}>
            {tab.id === 'ondc' && <Globe size={13} />}
            {tab.label}
          </button>
        ))}
      </div>
      {activeTab === 'health' && <ChannelHealthTab />}
      {activeTab === 'sku_mapping' && <SKUMappingTab />}
      {activeTab === 'pnl' && <PnlTab />}
      {activeTab === 'pricing_rules' && <PricingRulesTab />}
      {activeTab === 'ondc' && <ONDCTab />}
      {activeTab === 'sync' && <MarketplaceSyncPanel />}
    </div>
  );
}
