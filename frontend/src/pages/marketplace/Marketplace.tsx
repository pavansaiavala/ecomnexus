import { useState, useEffect, useCallback } from 'react';
import { Loader2, RefreshCw, Plus, Search } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

type MktTab = 'health' | 'sku_mapping' | 'pnl';
const TABS = [
  { id: 'health' as MktTab, label: 'Channel Health' },
  { id: 'sku_mapping' as MktTab, label: 'SKU Mapping' },
  { id: 'pnl' as MktTab, label: 'P&L by Channel' },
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
  padding: '8px 14px', background: 'var(--orange)', color: '#fff', border: 'none',
  borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '6px',
};
const inp = {
  width: '100%', padding: '10px 12px', borderRadius: '8px',
  border: '1px solid var(--card-border)', fontSize: '13px', boxSizing: 'border-box' as const,
};

// ─── Modal ─────────────────────────────────────────────────────────────────────
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: '#fff', borderRadius: 'var(--radius)', padding: '24px', width: '460px', maxWidth: '90vw', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>{title}</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)', lineHeight: 1 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ─── Channel Health ────────────────────────────────────────────────────────────
const ChannelHealthTab = () => {
  const [channels, setChannels] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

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
      <Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} />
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
            </div>
          );
        })}
        {channels.length === 0 && (
          <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
            No marketplace channels connected yet
          </div>
        )}
      </div>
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
      // POST to create a new mapping — fall back to a patch on a placeholder if needed
      await (api as any).marketplace.createSkuMapping
        ? (api as any).marketplace.createSkuMapping(form)
        : api.marketplace.updateSKUMapping('new', form);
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
                <Loader2 size={20} className="animate-spin" style={{ color: 'var(--orange)' }} />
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
              style={{ padding: '10px 20px', background: 'var(--orange)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', opacity: (!form.internal_sku || !form.marketplace_sku || !form.channel) ? 0.5 : 1 }}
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
                <Loader2 size={20} className="animate-spin" style={{ color: 'var(--orange)' }} />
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

// ─── Main ──────────────────────────────────────────────────────────────────────
export default function Marketplace() {
  const [activeTab, setActiveTab] = useState<MktTab>('health');

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', gap: '4px', background: 'var(--card-bg)', borderRadius: '10px', padding: '4px', width: 'fit-content', boxShadow: 'var(--shadow)' }}>
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{
            padding: '10px 20px', borderRadius: '8px', border: 'none', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
            background: activeTab === tab.id ? 'var(--orange)' : 'transparent',
            color: activeTab === tab.id ? '#fff' : 'var(--text-secondary)',
          }}>{tab.label}</button>
        ))}
      </div>
      {activeTab === 'health' && <ChannelHealthTab />}
      {activeTab === 'sku_mapping' && <SKUMappingTab />}
      {activeTab === 'pnl' && <PnlTab />}
    </div>
  );
}
