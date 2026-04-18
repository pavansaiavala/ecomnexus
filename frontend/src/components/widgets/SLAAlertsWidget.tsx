import { useState, useEffect } from 'react';
import api from '../../services/api';
import { formatRelativeDate } from '../../lib/utils';

interface SLAOrder {
  id: string;
  order_number: string;
  customer_name: string;
  sla_deadline: string;
  status: string;
  minutes_remaining: number;
}

export default function SLAAlertsWidget({ config }: { config: any }) {
  const [orders, setOrders] = useState<SLAOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const limit: number = config.limit ?? 6;

  useEffect(() => {
    setLoading(true);
    api.orders
      .list({ sla_status: 'AT_RISK', limit, ordering: 'sla_deadline' })
      .then((res: any) => {
        setOrders((res.results ?? res ?? []).slice(0, limit));
      })
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  }, [limit]);

  if (loading) {
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
        Loading...
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
        No orders approaching SLA breach
      </div>
    );
  }

  return (
    <div style={{ height: '100%', overflow: 'auto' }}>
      {orders.map(order => {
        const minsLeft = order.minutes_remaining ?? 0;
        const urgency = minsLeft <= 30 ? 'critical' : minsLeft <= 120 ? 'warning' : 'normal';
        const borderColor = urgency === 'critical' ? 'var(--red)' : urgency === 'warning' ? 'var(--amber)' : 'var(--blue)';
        const badgeColor = urgency === 'critical'
          ? { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' }
          : urgency === 'warning'
            ? { bg: 'rgba(245,158,11,0.1)', color: '#d97706' }
            : { bg: 'rgba(59,130,246,0.1)', color: '#3b82f6' };

        const timeLabel = minsLeft <= 0
          ? 'BREACHED'
          : minsLeft < 60
            ? `${minsLeft}m left`
            : `${Math.floor(minsLeft / 60)}h ${minsLeft % 60}m left`;

        return (
          <div key={order.id} style={{
            padding: '10px 14px',
            borderBottom: '1px solid rgba(0,0,0,0.04)',
            borderLeft: `3px solid ${borderColor}`,
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px',
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, fontFamily: 'var(--mono)' }}>
                  {order.order_number}
                </span>
                <span style={{
                  padding: '1px 5px', borderRadius: '3px', fontSize: '9px', fontWeight: 700,
                  background: badgeColor.bg, color: badgeColor.color,
                }}>
                  {timeLabel}
                </span>
              </div>
              <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '1px' }}>
                {order.customer_name ?? '—'}
                {order.sla_deadline && (
                  <span> · Due {formatRelativeDate(order.sla_deadline)}</span>
                )}
              </div>
            </div>
            <div style={{
              padding: '2px 6px', borderRadius: '4px', fontSize: '9px', fontWeight: 700,
              background: 'rgba(0,0,0,0.05)', color: 'var(--text-muted)', whiteSpace: 'nowrap',
            }}>
              {order.status}
            </div>
          </div>
        );
      })}
    </div>
  );
}
