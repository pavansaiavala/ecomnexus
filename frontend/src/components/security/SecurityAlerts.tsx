import { useState, useEffect } from 'react';
import api from '../../services/api';
import { formatRelativeDate } from '../../lib/utils';

interface Alert {
  id: string;
  alert_type: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'OPEN' | 'INVESTIGATING' | 'RESOLVED' | 'ACKNOWLEDGED' | 'DISMISSED';
  description: string;
  user_email: string;
  ip_address: string;
  created_at: string;
}

const SEVERITY_COLORS: Record<Alert['severity'], { bg: string; color: string }> = {
  LOW:      { bg: 'rgba(59,130,246,0.1)',  color: '#1d4ed8' },
  MEDIUM:   { bg: 'rgba(245,158,11,0.1)',  color: '#b45309' },
  HIGH:     { bg: 'rgba(239,68,68,0.1)',   color: '#b91c1c' },
  CRITICAL: { bg: 'rgba(220,38,38,0.15)',  color: '#991b1b' },
};

export default function SecurityAlerts() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [acknowledging, setAcknowledging] = useState<string | null>(null);

  const load = () => {
    api.security.getAlerts({ status: 'OPEN' }).then((res: any) => {
      setAlerts(res.results ?? []);
      setLoading(false);
    }).catch(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const acknowledge = async (id: string) => {
    setAcknowledging(id);
    try {
      await api.security.acknowledgeAlert(id);
      // Remove from list after acknowledging
      setAlerts(prev => prev.filter(a => a.id !== id));
    } catch {
      // silently fail — alert stays visible
    } finally {
      setAcknowledging(null);
    }
  };

  if (loading || alerts.length === 0) return null;

  return (
    <div style={{
      background: '#fff7ed',
      border: '1px solid rgba(245,158,11,0.3)',
      borderRadius: 'var(--radius)',
      padding: '16px 20px',
      marginBottom: '4px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
        <span style={{ fontSize: '18px' }}>⚠️</span>
        <h3 style={{ fontSize: '13px', fontWeight: 700, color: '#92400e' }}>
          {alerts.length} security alert{alerts.length !== 1 ? 's' : ''} need{alerts.length === 1 ? 's' : ''} review
        </h3>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {alerts.map(a => (
          <div key={a.id} style={{
            display: 'flex', alignItems: 'center', gap: '8px',
            padding: '8px 10px',
            background: 'rgba(255,255,255,0.6)',
            borderRadius: '6px',
            border: '1px solid rgba(245,158,11,0.15)',
          }}>
            <span style={{
              padding: '2px 6px', borderRadius: '3px', fontSize: '9px', fontWeight: 700,
              flexShrink: 0,
              ...SEVERITY_COLORS[a.severity],
            }}>{a.severity}</span>
            <span style={{ fontSize: '12px', color: 'var(--text-secondary)', flex: 1 }}>
              {a.description}
            </span>
            <span style={{ fontSize: '10px', color: 'var(--text-muted)', flexShrink: 0 }}>
              {formatRelativeDate(a.created_at)}
            </span>
            <button
              onClick={() => acknowledge(a.id)}
              disabled={acknowledging === a.id}
              style={{
                padding: '4px 10px', flexShrink: 0,
                background: 'var(--bg)', border: '1px solid rgba(245,158,11,0.4)',
                borderRadius: '4px', fontSize: '11px', fontWeight: 600,
                color: '#b45309', cursor: acknowledging === a.id ? 'not-allowed' : 'pointer',
                opacity: acknowledging === a.id ? 0.6 : 1,
              }}
            >
              {acknowledging === a.id ? '...' : 'Acknowledge'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
