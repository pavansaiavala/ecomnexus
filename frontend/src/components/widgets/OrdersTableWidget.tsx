import { useState, useEffect } from 'react';
import api from '../../services/api';

interface OrderRow {
  id: string;
  order_number: string;
  customer_name: string;
  grand_total_paise: number;
  status: string;
  created_at: string;
}

const STATUS_COLORS: Record<string, { bg: string; color: string }> = {
  PENDING:    { bg: 'rgba(245,158,11,0.1)',  color: '#d97706' },
  CONFIRMED:  { bg: 'rgba(99,102,241,0.1)',  color: '#6366f1' },
  PROCESSING: { bg: 'rgba(59,130,246,0.1)',  color: '#3b82f6' },
  SHIPPED:    { bg: 'rgba(139,92,246,0.1)',  color: '#7c3aed' },
  DELIVERED:  { bg: 'rgba(16,185,129,0.1)',  color: '#059669' },
  CANCELLED:  { bg: 'rgba(239,68,68,0.1)',   color: '#dc2626' },
  RETURNED:   { bg: 'rgba(107,114,128,0.1)', color: '#6b7280' },
};

export default function OrdersTableWidget({ config }: { config: any }) {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.orders.list({ limit: config.limit ?? 5, ordering: '-created_at' })
      .then((res: any) => {
        setOrders((res.results ?? res ?? []).slice(0, config.limit ?? 5));
      })
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  }, [config.limit]);

  if (loading) {
    return (
      <div style={{ padding: '16px', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
        Loading...
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
        No recent orders
      </div>
    );
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{ flex: 1, overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
          <thead>
            <tr style={{ background: 'var(--cream2)', position: 'sticky', top: 0 }}>
              <th style={thStyle}>Order</th>
              <th style={thStyle}>Customer</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Amount</th>
              <th style={thStyle}>Status</th>
            </tr>
          </thead>
          <tbody>
            {orders.map(o => {
              const sc = STATUS_COLORS[o.status] ?? { bg: 'rgba(0,0,0,0.05)', color: 'var(--text-muted)' };
              return (
                <tr key={o.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                  <td style={tdStyle}>
                    <span style={{ fontFamily: 'var(--mono)', fontSize: '10px' }}>{o.order_number}</span>
                  </td>
                  <td style={{ ...tdStyle, maxWidth: '100px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {o.customer_name ?? '—'}
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontFamily: 'var(--mono)' }}>
                    ₹{((o.grand_total_paise ?? 0) / 100).toLocaleString()}
                  </td>
                  <td style={tdStyle}>
                    <span style={{
                      padding: '2px 6px', borderRadius: '4px', fontSize: '9px', fontWeight: 700,
                      background: sc.bg, color: sc.color, textTransform: 'uppercase',
                    }}>
                      {o.status}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const thStyle: React.CSSProperties = {
  padding: '6px 10px', textAlign: 'left', fontWeight: 700,
  fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.04em',
  color: 'var(--text-muted)',
};

const tdStyle: React.CSSProperties = {
  padding: '7px 10px',
};
