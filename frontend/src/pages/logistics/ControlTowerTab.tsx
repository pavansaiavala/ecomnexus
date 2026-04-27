import React, { useState, useEffect } from 'react';
import {
  Truck, AlertTriangle, CheckCircle2, RefreshCw, Loader2,
  Clock, Box, Calendar, AlertOctagon, ChevronDown, ChevronRight,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

const cardStyle = {
  background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)',
};

const btnSecondary = {
  padding: '8px 14px', background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '6px',
};

const fmtDate = (d: any) =>
  d ? new Date(d).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—';

// ─── Carrier Section ─────────────────────────────────────────────
const CarrierSection = ({ carrier, shipments }: { carrier: string; shipments: any[] }) => {
  const [expanded, setExpanded] = useState(true);

  const atRisk = shipments.filter((s) => {
    if (!s.eta || !s.promised_date) return false;
    return new Date(s.eta) > new Date(s.promised_date);
  });

  const CARRIER_COLORS: Record<string, string> = {
    DELHIVERY: 'var(--blue)',
    SHIPROCKET: 'var(--lemon)',
    BLUEDART: '#0f62fe',
    DTDC: 'var(--accent)',
    ECOM_EXPRESS: 'var(--amber)',
  };

  const color = CARRIER_COLORS[carrier.toUpperCase()] || 'var(--text-muted)';

  return (
    <div style={{ ...cardStyle, marginBottom: '12px', overflow: 'hidden' }}>
      {/* Carrier Header */}
      <div
        onClick={() => setExpanded(!expanded)}
        style={{
          padding: '14px 18px', display: 'flex', alignItems: 'center', gap: '12px',
          cursor: 'pointer', borderBottom: expanded ? '1px solid var(--card-border)' : 'none',
        }}
      >
        <div style={{
          width: '10px', height: '10px', borderRadius: '50%', background: color, flexShrink: 0,
        }} />
        <span style={{ fontWeight: 700, fontSize: '14px', flex: 1 }}>{carrier}</span>
        <span style={{
          fontSize: '12px', fontWeight: 700, padding: '3px 10px', borderRadius: '20px',
          background: `${color}20`, color,
        }}>
          {shipments.length} shipments
        </span>
        {atRisk.length > 0 && (
          <span style={{
            fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '20px',
            background: 'rgba(239,68,68,0.1)', color: 'var(--red)',
          }}>
            {atRisk.length} at risk
          </span>
        )}
        {expanded ? <ChevronDown size={16} style={{ color: 'var(--text-muted)' }} /> : <ChevronRight size={16} style={{ color: 'var(--text-muted)' }} />}
      </div>

      {/* Shipment Rows */}
      {expanded && (
        <div>
          <div style={{
            display: 'grid', gridTemplateColumns: '160px 1fr 120px 140px 100px',
            padding: '8px 18px', background: 'var(--cream2)',
            fontSize: '11px', fontWeight: 600, textTransform: 'uppercase' as const,
            color: 'var(--text-muted)', letterSpacing: '0.04em',
          }}>
            <span>AWB</span>
            <span>Customer</span>
            <span>City</span>
            <span>ETA</span>
            <span>SLA</span>
          </div>
          {shipments.map((s) => {
            const isAtRisk = s.eta && s.promised_date && new Date(s.eta) > new Date(s.promised_date);
            return (
              <div
                key={s.id || s.awb}
                style={{
                  display: 'grid', gridTemplateColumns: '160px 1fr 120px 140px 100px',
                  padding: '10px 18px', borderTop: '1px solid var(--cream2)',
                  alignItems: 'center',
                }}
              >
                <span style={{ fontFamily: 'var(--mono)', fontSize: '12px', fontWeight: 700, color: 'var(--blue)' }}>
                  {s.awb}
                </span>
                <span style={{ fontSize: '13px', color: 'var(--text-primary)' }}>
                  {s.customer_name || s.customer || '—'}
                </span>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  {s.destination_city || s.city || '—'}
                </span>
                <span style={{ fontSize: '12px', color: isAtRisk ? 'var(--red)' : 'var(--text-secondary)' }}>
                  {fmtDate(s.eta || s.estimated_delivery)}
                </span>
                {isAtRisk ? (
                  <span style={{
                    fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px',
                    background: 'rgba(239,68,68,0.1)', color: 'var(--red)',
                  }}>
                    AT RISK
                  </span>
                ) : (
                  <span style={{
                    fontSize: '11px', fontWeight: 600, padding: '3px 8px', borderRadius: '20px',
                    background: 'rgba(34,197,94,0.1)', color: 'var(--green)',
                  }}>
                    ON TIME
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ─── Main ControlTowerTab ─────────────────────────────────────────
const ControlTowerTab = () => {
  const [shipments, setShipments] = useState<any[]>([]);
  const [metrics, setMetrics] = useState<any>(null);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { error: toastError } = useToast();

  const fetchData = () => {
    // Poll active shipments (IN_TRANSIT + OUT_FOR_DELIVERY)
    api.logistics.listShipments({ status__in: 'IN_TRANSIT,OUT_FOR_DELIVERY', page_size: 200 })
      .then((r: any) => setShipments(Array.isArray(r) ? r : (r.results || [])))
      .catch(() => toastError('Failed to load shipments'));

    // Also fetch stats for the metric cards and alerts
    api.logistics.getStats()
      .then((data: any) => {
        setMetrics(data);
        setAlerts(data.alerts || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Group by carrier
  const byCarrier = shipments.reduce<Record<string, any[]>>((acc, s) => {
    const key = s.carrier_code || s.carrier_name || 'Unknown';
    (acc[key] = acc[key] ?? []).push(s);
    return acc;
  }, {});

  const statCards = [
    { label: 'In Transit', value: shipments.filter(s => (s.status || '').includes('TRANSIT') || (s.status || '').includes('Transit')).length, icon: Truck, color: 'var(--blue)' },
    { label: 'Out for Delivery', value: shipments.filter(s => (s.status || '').includes('DELIVERY') || (s.status || '').includes('Delivery')).length, icon: Box, color: 'var(--accent)' },
    { label: 'SLA at Risk', value: shipments.filter(s => s.eta && s.promised_date && new Date(s.eta) > new Date(s.promised_date)).length, icon: Clock, color: 'var(--red)' },
    { label: 'Carriers Active', value: Object.keys(byCarrier).length, icon: Calendar, color: 'var(--green)' },
    { label: 'Open Alerts', value: alerts.length, icon: AlertTriangle, color: 'var(--lemon-dark)' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '4px' }}>Control Tower</h3>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            Live view — auto-refreshes every 30 seconds
          </p>
        </div>
        <button onClick={fetchData} style={btnSecondary} disabled={loading}>
          {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          Refresh
        </button>
      </div>

      {/* Stat Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '12px' }}>
        {statCards.map((stat, i) => (
          <div key={i} style={{ ...cardStyle, padding: '16px' }}>
            <div style={{
              width: '36px', height: '36px', borderRadius: '8px',
              background: `${stat.color}18`,
              display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '10px',
            }}>
              <stat.icon size={18} style={{ color: stat.color }} />
            </div>
            <div style={{ fontSize: '24px', fontWeight: 800, color: stat.color }}>{stat.value}</div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Alerts */}
      {alerts.length > 0 && (
        <div style={{ ...cardStyle, padding: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
            <AlertOctagon size={16} style={{ color: 'var(--red)' }} />
            <h4 style={{ fontSize: '14px', fontWeight: 700 }}>Active Alerts</h4>
            <span style={{
              marginLeft: 'auto', fontSize: '11px', fontWeight: 700,
              padding: '2px 8px', borderRadius: '10px', background: 'var(--red)', color: '#fff',
            }}>
              {alerts.length}
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {alerts.slice(0, 5).map((alert, i) => (
              <div key={i} style={{
                padding: '10px 12px', background: 'var(--cream2)', borderRadius: '8px',
                borderLeft: `3px solid ${alert.severity === 'HIGH' ? 'var(--red)' : alert.severity === 'MEDIUM' ? 'var(--amber)' : 'var(--blue)'}`,
                display: 'flex', alignItems: 'center', gap: '10px',
              }}>
                <span style={{
                  fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px',
                  background: alert.severity === 'HIGH' ? 'var(--red)' : alert.severity === 'MEDIUM' ? 'var(--amber)' : 'var(--blue)',
                  color: '#fff', flexShrink: 0,
                }}>
                  {alert.severity || 'INFO'}
                </span>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)', flex: 1 }}>{alert.message}</span>
                {alert.awb && (
                  <span style={{ fontSize: '11px', fontFamily: 'var(--mono)', color: 'var(--blue)', flexShrink: 0 }}>
                    {alert.awb}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Shipments grouped by carrier */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px' }}>
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--accent)' }} />
        </div>
      ) : Object.keys(byCarrier).length === 0 ? (
        <div style={{ ...cardStyle, padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
          <CheckCircle2 size={40} style={{ marginBottom: '12px', opacity: 0.4 }} />
          <p style={{ fontSize: '14px' }}>No active shipments in transit</p>
        </div>
      ) : (
        <div>
          {Object.entries(byCarrier).map(([carrier, ships]) => (
            <CarrierSection key={carrier} carrier={carrier} shipments={ships} />
          ))}
        </div>
      )}
    </div>
  );
};

export default ControlTowerTab;
