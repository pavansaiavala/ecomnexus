import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, MapPin, Warehouse, Clock, Zap } from 'lucide-react';
import api from '../../services/api';

interface DeliveryZone {
  id: string;
  name?: string;
  pincode?: string;
  sla_minutes?: number;
  dark_store_name?: string;
  is_active?: boolean;
  orders_today?: number;
}

interface DarkStore {
  id: string;
  name?: string;
  address?: string;
  capacity?: number;
  active_orders?: number;
  status?: 'ACTIVE' | 'PAUSED' | 'OFFLINE';
}

export default function FastCommerce() {
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [darkStores, setDarkStores] = useState<DarkStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  useEffect(() => { load(); }, [load]);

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
          <button className="nx-btn" onClick={load}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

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

      <div className="nx-grid-2">
        <div className="nx-card">
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">Delivery Zones</div>
              <div className="nx-card-sub">Pincode to dark-store routing</div>
            </div>
          </div>
          <div className="nx-card-body p0">
            {loading ? (
              <div style={{ padding: '20px' }}>
                {[0, 1, 2].map(i => (
                  <div key={i} className="nx-skeleton" style={{ height: '42px', borderRadius: '8px', marginBottom: '8px' }} />
                ))}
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
                    {['Zone', 'Pincode', 'Store', 'SLA', 'Orders'].map(h => (
                      <th key={h} style={{ padding: '10px 14px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {zones.map(z => (
                    <tr key={z.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                      <td style={{ padding: '12px 14px', fontSize: '13px', fontWeight: 600 }}>{z.name || '—'}</td>
                      <td style={{ padding: '12px 14px', fontSize: '12px', fontFamily: 'var(--mono)' }}>{z.pincode || '—'}</td>
                      <td style={{ padding: '12px 14px', fontSize: '12px', color: 'var(--text-secondary)' }}>{z.dark_store_name || '—'}</td>
                      <td style={{ padding: '12px 14px', fontSize: '12px' }}>
                        <span style={{ padding: '2px 8px', borderRadius: '12px', background: 'var(--lemon-light)', color: 'var(--lemon-dark)', fontWeight: 700, fontSize: '11px' }}>
                          {z.sla_minutes || 0}m
                        </span>
                      </td>
                      <td style={{ padding: '12px 14px', fontSize: '13px', fontWeight: 600 }}>{z.orders_today || 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="nx-card">
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">Dark Stores</div>
              <div className="nx-card-sub">Micro-fulfillment centers</div>
            </div>
          </div>
          <div className="nx-card-body">
            {loading ? (
              <div>
                {[0, 1, 2].map(i => (
                  <div key={i} className="nx-skeleton" style={{ height: '52px', borderRadius: '10px', marginBottom: '8px' }} />
                ))}
              </div>
            ) : darkStores.length === 0 ? (
              <div style={{ padding: '28px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                No dark stores yet
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {darkStores.map(s => {
                  const tone = s.status === 'ACTIVE' ? 'green' : s.status === 'PAUSED' ? 'lemon' : 'red';
                  const capacityUsed = s.capacity ? Math.round(((s.active_orders || 0) / s.capacity) * 100) : 0;
                  return (
                    <div key={s.id} style={{ padding: '12px 14px', background: 'var(--bg-secondary)', borderRadius: '10px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <div style={{ fontSize: '13px', fontWeight: 700 }}>{s.name || '—'}</div>
                        <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '12px', background: `var(--${tone}-light)`, color: `var(--${tone}-dark)` }}>{s.status || 'UNKNOWN'}</span>
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '6px' }}>{s.address || '—'}</div>
                      <div style={{ height: '4px', background: 'var(--bg-tertiary)', borderRadius: '2px', overflow: 'hidden' }}>
                        <div style={{ width: `${Math.min(capacityUsed, 100)}%`, height: '100%', background: capacityUsed > 80 ? 'var(--red)' : capacityUsed > 60 ? 'var(--lemon)' : 'var(--green)' }} />
                      </div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px', display: 'flex', justifyContent: 'space-between' }}>
                        <span>{s.active_orders || 0} active orders</span>
                        <span>{capacityUsed}% capacity</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
