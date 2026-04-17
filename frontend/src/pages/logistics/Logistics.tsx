import React, { useState, useEffect, useCallback } from 'react';
import { Truck, Package, MapPin, AlertTriangle, Search, CheckCircle2, RefreshCw, Loader2, FileText } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

type LogisticsTab = 'shipments' | 'carriers' | 'ndr';

const fmt = (n: any) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const fmtDate = (d: any) => d ? new Date(d).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—';

const cardStyle = { background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)' };
const btnPrimary = { padding: '8px 14px', background: 'var(--orange)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' };
const btnSecondary = { padding: '8px 14px', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' };

const StatusBadge = ({ status }: { status: string }) => {
  const map: Record<string, { bg: string; color: string }> = {
    'Label Generated': { bg: 'var(--blue)', color: '#fff' },
    'In Transit': { bg: 'var(--purple)', color: '#fff' },
    'Out for Delivery': { bg: 'var(--amber)', color: '#fff' },
    'Delivered': { bg: 'var(--green)', color: '#fff' },
    'NDR': { bg: 'var(--red)', color: '#fff' },
    'RTO': { bg: 'var(--orange)', color: '#fff' },
    'PENDING': { bg: 'var(--amber)', color: '#fff' },
    'REATTEMPT': { bg: 'var(--blue)', color: '#fff' },
    'RESOLVED': { bg: 'var(--green)', color: '#fff' },
  };
  const style = map[status] || { bg: 'var(--text-muted)', color: '#fff' };
  return <span style={{ fontSize: '11px', fontWeight: 600, padding: '3px 10px', borderRadius: '20px', background: style.bg, color: style.color }}>{status}</span>;
};

// ─── Shipments Tab ────────────────────────────────────────────────────────────
const ShipmentsTab = () => {
  const [shipments, setShipments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.logistics.getShipments().catch(() => ({ results: [] }));
      setShipments(Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = shipments.filter((s: any) => {
    const matchesSearch = !search || (s.awb || '').toLowerCase().includes(search.toLowerCase()) || (s.order_number || '').toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || s.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const stats = {
    total: shipments.length,
    delivered: shipments.filter((s: any) => s.status === 'Delivered').length,
    inTransit: shipments.filter((s: any) => s.status === 'In Transit').length,
    ndr: shipments.filter((s: any) => s.status === 'NDR').length,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px' }}>
        {[
          { label: 'Total Shipments', value: stats.total, icon: Package, color: 'var(--blue)' },
          { label: 'Delivered', value: stats.delivered, icon: CheckCircle2, color: 'var(--green)' },
          { label: 'In Transit', value: stats.inTransit, icon: Truck, color: 'var(--purple)' },
          { label: 'NDR Pending', value: stats.ndr, icon: AlertTriangle, color: 'var(--red)' },
        ].map((s, i) => (
          <div key={i} style={{ ...cardStyle, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: `${s.color}15`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <s.icon size={18} style={{ color: s.color }} />
            </div>
            <div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{s.label}</p>
              <p style={{ fontSize: '18px', fontWeight: 700 }}>{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', width: '260px' }}>
            <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input type="text" placeholder="Search AWB, Order..." value={search} onChange={e => setSearch(e.target.value)} style={{ width: '100%', padding: '10px 12px 10px 36px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px' }} />
          </div>
          {['ALL', 'In Transit', 'Delivered', 'NDR'].map(s => (
            <button key={s} onClick={() => setStatusFilter(s)} style={{
              padding: '6px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 600,
              background: statusFilter === s ? 'var(--orange)' : 'var(--cream-2)',
              color: statusFilter === s ? '#fff' : 'var(--text-secondary)', border: 'none', cursor: 'pointer'
            }}>{s}</button>
          ))}
        </div>
        <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} /></div>
      ) : (
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream-2)' }}>
              <tr>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>AWB</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Order</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Carrier</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Status</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Destination</th>
                <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Cost</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', padding: '48px 0', color: 'var(--text-muted)' }}>No shipments found</td></tr>}
              {filtered.map((s: any) => (
                <tr key={s.id} style={{ borderBottom: '1px solid var(--cream-2)' }}>
                  <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px', fontWeight: 600 }}>{s.awb}</td>
                  <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>{s.order_number || '—'}</td>
                  <td style={{ padding: '12px 16px', color: 'var(--text-primary)' }}>{s.carrier_name || s.carrier_code || '—'}</td>
                  <td style={{ padding: '12px 16px' }}><StatusBadge status={s.status} /></td>
                  <td style={{ padding: '12px 16px', color: 'var(--text-secondary)' }}>{s.destination_city || '—'}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 600 }}>{fmt(s.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ─── Carriers Tab ─────────────────────────────────────────────────────────────
const CarriersTab = () => {
  const [carriers, setCarriers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.logistics.getCarriers().catch(() => ({ results: [] }));
      setCarriers(Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} /></div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
          {carriers.map((c: any) => (
            <div key={c.id} style={{ ...cardStyle, padding: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'var(--cream-2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Truck size={20} style={{ color: 'var(--orange)' }} />
                  </div>
                  <div>
                    <p style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{c.name}</p>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{c.code}</p>
                  </div>
                </div>
                <span style={{ fontSize: '11px', fontWeight: 600, padding: '3px 10px', borderRadius: '20px', background: c.is_active ? 'var(--green)' : 'var(--text-muted)', color: '#fff' }}>{c.is_active ? 'Active' : 'Inactive'}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px', fontSize: '12px' }}>
                <div><p style={{ color: 'var(--text-muted)' }}>COD Supported</p><p style={{ fontWeight: 500 }}>{c.cod_supported ? 'Yes' : 'No'}</p></div>
                <div><p style={{ color: 'var(--text-muted)' }}>Max Weight</p><p style={{ fontWeight: 500 }}>{((c.max_weight_grams || 0) / 1000).toFixed(1)} kg</p></div>
              </div>
            </div>
          ))}
          {carriers.length === 0 && <div style={{ ...cardStyle, textAlign: 'center', padding: '48px', gridColumn: '1 / -1' }}><p style={{ color: 'var(--text-muted)' }}>No carriers configured</p></div>}
        </div>
      )}
    </div>
  );
};

// ─── NDR Tab ──────────────────────────────────────────────────────────────────
const NdrTab = () => {
  const { success, error: toastError } = useToast();
  const [ndrs, setNdrs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>('ALL');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.logistics.getNdrs().catch(() => ({ results: [] }));
      setNdrs(Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleAction = async (id: string, action: string) => {
    setActionLoading(id);
    try {
      await api.logistics.updateNdr(id, { action });
      success(`NDR marked as ${action}`);
      load();
    } catch (e: any) {
      toastError(e.message || 'Failed to update NDR');
    } finally {
      setActionLoading(null);
    }
  };

  const filtered = filter === 'ALL' ? ndrs : ndrs.filter((n: any) => n.action === filter);
  const stats = {
    pending: ndrs.filter((n: any) => n.action === 'PENDING').length,
    reattempt: ndrs.filter((n: any) => n.action === 'REATTEMPT').length,
    rto: ndrs.filter((n: any) => n.action === 'RTO').length,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>
        {[
          { label: 'Pending', value: stats.pending, color: 'var(--amber)' },
          { label: 'Reattempt', value: stats.reattempt, color: 'var(--blue)' },
          { label: 'RTO', value: stats.rto, color: 'var(--red)' },
        ].map((s, i) => (
          <div key={i} style={{ ...cardStyle, padding: '16px 20px', borderLeft: `4px solid ${s.color}` }}>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{s.label}</p>
            <p style={{ fontSize: '22px', fontWeight: 700, color: s.color, marginTop: '4px' }}>{s.value}</p>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '6px' }}>
          {['ALL', 'PENDING', 'REATTEMPT', 'RTO', 'RESOLVED'].map(f => (
            <button key={f} onClick={() => setFilter(f)} style={{
              padding: '6px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 600,
              background: filter === f ? 'var(--orange)' : 'var(--cream-2)',
              color: filter === f ? '#fff' : 'var(--text-secondary)', border: 'none', cursor: 'pointer'
            }}>{f}</button>
          ))}
        </div>
        <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} /></div>
      ) : (
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream-2)' }}>
              <tr>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>AWB</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Carrier</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Reason</th>
                <th style={{ padding: '12px 16px', textAlign: 'center', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Attempt</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Action</th>
                <th style={{ padding: '12px 16px', textAlign: 'center', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', padding: '48px 0', color: 'var(--text-muted)' }}>No NDR records</td></tr>}
              {filtered.map((n: any) => (
                <tr key={n.id} style={{ borderBottom: '1px solid var(--cream-2)' }}>
                  <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px', fontWeight: 600 }}>{n.awb}</td>
                  <td style={{ padding: '12px 16px', color: 'var(--text-secondary)' }}>{n.carrier_code || '—'}</td>
                  <td style={{ padding: '12px 16px', color: 'var(--text-secondary)', fontSize: '12px' }}>{n.ndr_reason || 'N/A'}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'center' }}><span style={{ fontSize: '11px', background: 'var(--cream-2)', padding: '2px 8px', borderRadius: '10px' }}>{n.attempt_number}</span></td>
                  <td style={{ padding: '12px 16px' }}><StatusBadge status={n.action} /></td>
                  <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                    {n.action === 'PENDING' && (
                      <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }}>
                        <button onClick={() => handleAction(n.id, 'REATTEMPT')} disabled={actionLoading === n.id} style={{ ...btnPrimary, padding: '4px 10px', fontSize: '11px', background: 'var(--blue)', opacity: actionLoading === n.id ? 0.5 : 1 }}>Reattempt</button>
                        <button onClick={() => handleAction(n.id, 'RTO')} disabled={actionLoading === n.id} style={{ ...btnPrimary, padding: '4px 10px', fontSize: '11px', background: 'var(--red)', opacity: actionLoading === n.id ? 0.5 : 1 }}>RTO</button>
                      </div>
                    )}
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
export default function Logistics() {
  const [activeTab, setActiveTab] = useState<LogisticsTab>('shipments');

  const tabs: { id: LogisticsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'shipments', label: 'Shipments', icon: <Package size={16} /> },
    { id: 'carriers', label: 'Carriers', icon: <Truck size={16} /> },
    { id: 'ndr', label: 'NDR', icon: <AlertTriangle size={16} /> },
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
      {activeTab === 'shipments' && <ShipmentsTab />}
      {activeTab === 'carriers' && <CarriersTab />}
      {activeTab === 'ndr' && <NdrTab />}
    </div>
  );
}
